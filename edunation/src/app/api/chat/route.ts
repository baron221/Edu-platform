import { streamText } from 'ai';
import { google } from '@ai-sdk/google';
import prisma from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { buildCourseKnowledge } from '@/lib/courseKnowledge';

// Allow streaming responses up to 60 seconds (course-wide context is larger)
export const maxDuration = 60;

const LANGUAGE_NAMES: Record<string, string> = { en: 'English', uz: 'Uzbek (Latin script)', ru: 'Russian' };

export async function POST(req: Request) {
    try {
        const body = await req.json();
        console.log("INCOMING CHAT REQUEST:", { ...body, images: body.images ? `[${body.images.length} images]` : 'none' });

        const { messages, chatId, context, lessonId, courseId, images, language } = body;
        const session = await getServerSession(authOptions);
        const sessionUser = session?.user as { id?: string; role?: string } | undefined;
        const userId = sessionUser?.id;

        // Determine or create session ID
        let currentChatId = chatId;

        if (!currentChatId) {
            const newSession = await (prisma as any).chatSession.create({
                data: {
                    userId: userId || null, // allow null for anonymous
                    title: 'Chat Session',
                }
            });
            currentChatId = newSession.id;
        } else {
            // Ensure the session exists
            const existingSession = await (prisma as any).chatSession.findUnique({ where: { id: currentChatId } });
            if (!existingSession) {
                await (prisma as any).chatSession.create({
                    data: {
                        id: currentChatId,
                        userId: userId || null,
                        title: 'Chat Session',
                    }
                });
            }
        }

        // Save the incoming user message to the DB
        const lastUserMessage = messages[messages.length - 1];
        if (lastUserMessage && lastUserMessage.role === 'user') {
            const textContent = lastUserMessage.parts?.map((p: any) => p.text).join('') || lastUserMessage.content || '';
            await (prisma as any).chatMessage.create({
                data: {
                    chatSessionId: currentChatId,
                    role: 'user',
                    content: textContent,
                }
            });
        }

        let systemPromptContext = context ? `\n\nCurrent Context: ${String(context).slice(0, 1000)}` : '';

        // Course-wide knowledge base (only lessons this user may open)
        let resolvedCourseId: string | undefined = typeof courseId === 'string' ? courseId : undefined;
        if (!resolvedCourseId && typeof lessonId === 'string') {
            const lesson = await prisma.lesson.findUnique({
                where: { id: lessonId },
                select: { courseId: true },
            });
            resolvedCourseId = lesson?.courseId;
        }

        if (resolvedCourseId) {
            const knowledge = await buildCourseKnowledge(
                resolvedCourseId,
                typeof lessonId === 'string' ? lessonId : undefined,
                { id: userId, role: sessionUser?.role }
            );
            if (knowledge && knowledge.text) {
                systemPromptContext += `

COURSE KNOWLEDGE BASE
Answer from the course material below whenever it covers the question.
- When you use it, cite the lesson in bold at the end of the sentence or paragraph, e.g. **(Lesson 3: CSS Flexbox)**.
- Prefer the CURRENT LESSON, but connect ideas to other lessons when helpful ("you saw this in Lesson 2").
- If the material does not cover the question, say so briefly, then answer from general knowledge without citing a lesson.
- Never claim a lesson says something it does not.

<course_material>
${knowledge.text}
</course_material>`;
            }
        }

        const replyLanguage = LANGUAGE_NAMES[language as string];
        if (replyLanguage) {
            systemPromptContext += `\n\nThe student's interface language is ${replyLanguage}. Reply in the language the student writes in; if unclear, use ${replyLanguage}.`;
        }

        const coreMessages = messages.map((m: any) => {
            let content = m.content;
            if (!content && m.parts) {
                content = m.parts.reduce((acc: string, part: any) => {
                    if (part.type === 'text') return acc + part.text;
                    return acc;
                }, '');
            }
            return {
                role: m.role,
                content: content || ''
            };
        });

        // Inject images into the last user message for multimodal processing
        if (images && images.length > 0) {
            console.log("Processing images:", images.length);
            const lastMsg = coreMessages[coreMessages.length - 1];
            if (lastMsg && lastMsg.role === 'user') {
                if (typeof lastMsg.content === 'string') {
                    lastMsg.content = [{ type: 'text', text: lastMsg.content }];
                }
                images.forEach((imgData: string) => {
                    const mimeType = imgData.split(';')[0].split(':')[1];
                    const base64Data = imgData.split(',')[1];
                    (lastMsg.content as any[]).push({ type: 'image', image: base64Data, mimeType });
                });
                console.log("Appended images to last message parts.");
            }
        }

        console.log("Calling streamText...");

        const result = streamText({
            model: google('gemini-2.5-flash'),
            system: `You are a helpful, expert teaching assistant for the e-learning platform EduNationUz.
    Your goal is to help students understand course material, explain concepts clearly, and guide them to the right answers without simply doing the work for them.
    Keep your answers concise, encouraging, and formatted in clean markdown. 
    If a student asks a highly complex technical question, break it down step-by-step.
    Always be polite and professional.` + systemPromptContext,
            messages: coreMessages,
            onFinish: async ({ text }) => {
                // Save the AI's response to the DB when it finishes streaming
                if (text) {
                    await (prisma as any).chatMessage.create({
                        data: {
                            chatSessionId: currentChatId,
                            role: 'assistant',
                            content: text,
                        }
                    });
                }
            },
        });

        const response = result.toUIMessageStreamResponse({
            headers: {
                'X-Chat-Id': currentChatId,
            }
        });

        console.log("Successfully returning stream response");
        return response;

    } catch (error) {
        console.error("CRITICAL ERROR IN /api/chat:", error);
        return Response.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

// Optional GET method to fetch chat history by ID
export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const chatId = searchParams.get('chatId');

    if (!chatId) {
        return Response.json({ messages: [] });
    }

    const dbMessages = await (prisma as any).chatMessage.findMany({
        where: { chatSessionId: chatId },
        orderBy: { createdAt: 'asc' },
    });

    const formattedMessages = dbMessages.map((msg: any) => ({
        id: msg.id,
        role: msg.role,
        parts: [{ type: 'text', text: msg.content }],
    }));

    return Response.json({ messages: formattedMessages });
}
