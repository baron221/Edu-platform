import prisma from '@/lib/prisma';

/**
 * Builds the knowledge base the AI tutor uses for a whole course.
 *
 * Gemini 2.5 Flash has a very large context window, so instead of a vector
 * database we pass the course material directly and ask the model to cite the
 * lesson it used. The current lesson always comes first and is never cut;
 * the other lessons share the remaining budget.
 *
 * Only lessons the user is allowed to open are included, so the tutor can't
 * be used to read paid lessons.
 */

const TOTAL_BUDGET_CHARS = 200_000;
const MIN_LESSON_CHARS = 1_500;

export interface TutorUser {
    id?: string;
    role?: string;
}

export interface CourseKnowledge {
    courseTitle: string;
    text: string;
    lessonCount: number;
}

interface LessonRow {
    id: string;
    title: string;
    order: number;
    isFree: boolean;
    description: string | null;
    content: string | null;
    resources: { title: string; description: string | null; type: string }[];
}

function lessonBlock(lesson: LessonRow, index: number, limit: number): string {
    const parts: string[] = [`### [Lesson ${index}] ${lesson.title}`];
    if (lesson.description) parts.push(lesson.description.trim());
    if (lesson.content) parts.push(lesson.content.trim());
    for (const r of lesson.resources) {
        // AI-generated summaries / cheat sheets are stored as resources
        if (r.type === 'summary' && r.description) {
            parts.push(`Summary — ${r.title}:\n${r.description.trim()}`);
        }
    }
    const block = parts.join('\n\n');
    return block.length > limit ? block.slice(0, limit) + '\n[...truncated]' : block;
}

export async function buildCourseKnowledge(
    courseId: string,
    currentLessonId: string | undefined,
    user: TutorUser
): Promise<CourseKnowledge | null> {
    const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: {
            title: true,
            description: true,
            isFree: true,
            instructorId: true,
            lessons: {
                orderBy: { order: 'asc' },
                select: {
                    id: true,
                    title: true,
                    order: true,
                    isFree: true,
                    description: true,
                    content: true,
                    resources: { select: { title: true, description: true, type: true } },
                },
            },
        },
    });
    if (!course) return null;

    const isStaff = user.role === 'admin' || (!!user.id && course.instructorId === user.id);
    let isEnrolled = false;
    if (user.id && !isStaff) {
        const enrollment = await prisma.enrollment.findUnique({
            where: { userId_courseId: { userId: user.id, courseId } },
            select: { id: true },
        });
        isEnrolled = !!enrollment;
    }
    const fullAccess = isStaff || isEnrolled || course.isFree;

    // Number lessons by their position in the course, as students see them
    const lessons: LessonRow[] = course.lessons;
    const numbered = lessons.map((lesson, i) => ({ lesson, index: i + 1 }));
    const visible = numbered.filter(({ lesson }) => fullAccess || lesson.isFree);
    if (visible.length === 0) {
        return { courseTitle: course.title, text: '', lessonCount: 0 };
    }

    const current = visible.find(({ lesson }) => lesson.id === currentLessonId);
    const others = visible.filter((v) => v !== current);

    const blocks: string[] = [];
    let remaining = TOTAL_BUDGET_CHARS;

    if (current) {
        const block = lessonBlock(current.lesson, current.index, TOTAL_BUDGET_CHARS / 2);
        blocks.push(`## CURRENT LESSON (the student is watching this now)\n${block}`);
        remaining -= block.length;
    }

    if (others.length > 0) {
        const perLesson = Math.max(MIN_LESSON_CHARS, Math.floor(remaining / others.length));
        const otherBlocks: string[] = [];
        for (const { lesson, index } of others) {
            if (remaining <= 0) break;
            const block = lessonBlock(lesson, index, Math.min(perLesson, remaining));
            otherBlocks.push(block);
            remaining -= block.length;
        }
        blocks.push(`## OTHER LESSONS IN THIS COURSE\n${otherBlocks.join('\n\n')}`);
    }

    const hiddenCount = course.lessons.length - visible.length;
    const header = [
        `# Course: ${course.title}`,
        course.description ? course.description.trim() : '',
        hiddenCount > 0
            ? `Note: ${hiddenCount} paid lesson(s) are not included because the student has not enrolled. If asked about them, suggest enrolling.`
            : '',
    ].filter(Boolean).join('\n');

    return {
        courseTitle: course.title,
        text: `${header}\n\n${blocks.join('\n\n')}`,
        lessonCount: visible.length,
    };
}
