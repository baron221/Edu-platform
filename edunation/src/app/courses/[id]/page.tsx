'use client';
import { useState, useEffect, use, useRef } from 'react';
import { notFound, useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import styles from './page.module.css';
import AIAssistant from '@/components/AIAssistant';
import AIQuizPlayer from '@/components/AIQuizPlayer';
import ReactMarkdown from 'react-markdown';
import MuxPlayer from '@mux/mux-player-react';
import QuizViewer from '@/components/QuizViewer';
import ResourceList from '@/components/ResourceList';
import CertificateModal from '@/components/CertificateModal';
import ReviewsSection from '@/components/ReviewsSection';
import { useSession } from 'next-auth/react';
import { toast } from 'react-hot-toast';
import AssignmentSection from '@/components/AssignmentSection';
import VideoNotesPanel from '@/components/VideoNotesPanel';

function formatUZS(price: number, currLabel: string) {
    if (price === 0) return '';
    return `${price.toLocaleString('ru-RU')} ${currLabel}`;
}

export default function CourseDetailPage() {
    const params = useParams();
    const id = params.id as string;
    const { t, language } = useLanguage();
    const router = useRouter();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [course, setCourse] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [activeLesson, setActiveLesson] = useState<any>(null);
    const [isSubscribed, setIsSubscribed] = useState(false);
    const [isEnrolled, setIsEnrolled] = useState(false);
    const [progress, setProgress] = useState<any[]>([]);
    const [error, setError] = useState(false);
    const [enrolling, setEnrolling] = useState(false);
    const [updatingProgress, setUpdatingProgress] = useState(false);
    const [showCert, setShowCert] = useState(false);
    const [showPaymentModal, setShowPaymentModal] = useState(false);
    const [isVideoFinished, setIsVideoFinished] = useState(false);
    const maxReachedTimeRef = useRef(0);
    const lastTimeRef = useRef(0);
    const lastSyncRef = useRef(0);
    // Refs for video players — used by VideoNotesPanel
    const muxPlayerRef = useRef<any>(null);
    const nativeVideoRef = useRef<HTMLVideoElement>(null);

    // Returns current video time (works with both Mux and native video)
    const getCurrentTime = (): number => {
        if (muxPlayerRef.current?.currentTime !== undefined) {
            return muxPlayerRef.current.currentTime ?? 0;
        }
        if (nativeVideoRef.current) {
            return nativeVideoRef.current.currentTime ?? 0;
        }
        return 0;
    };

    // Seeks the active video player to a given time
    const seekTo = (time: number) => {
        if (muxPlayerRef.current) {
            muxPlayerRef.current.currentTime = time;
        } else if (nativeVideoRef.current) {
            nativeVideoRef.current.currentTime = time;
        }
    };

    // Returns total duration of the active video
    const getDuration = (): number => {
        if (muxPlayerRef.current?.duration) return muxPlayerRef.current.duration;
        if (nativeVideoRef.current?.duration) return nativeVideoRef.current.duration;
        return 0;
    };

    const [processingPayment, setProcessingPayment] = useState(false);
    const { data: session } = useSession();
    const [showManualForm, setShowManualForm] = useState(false);
    const [receiptFile, setReceiptFile] = useState<File | null>(null);
    const [uploading, setUploading] = useState(false);
    const [manualSuccess, setManualSuccess] = useState(false);

    useEffect(() => {
        setLoading(true);
        fetch(`/api/courses/${id}`)
            .then(r => {
                if (!r.ok) throw new Error('Not found');
                return r.json();
            })
            .then(data => {
                setCourse(data);
                setIsSubscribed(data.isSubscribed);
                setIsEnrolled(data.isEnrolled);
                setProgress(data.progress || []);
                if (data.lessons && data.lessons.length > 0) {
                    setActiveLesson(data.lessons[0]);
                }
                setLoading(false);
            })
            .catch(() => {
                setError(true);
                setLoading(false);
            });
    }, [id]);

    // --- MUX POLLING LOGIC ---
    useEffect(() => {
        if (!activeLesson?.videoUrl?.startsWith('mux-upload:') || !course?.id) return;

        const interval = setInterval(async () => {
            try {
                const res = await fetch(`/api/instructor/courses/${course.id}/lessons/${activeLesson.id}/mux-status`);
                const data = await res.json();
                
                if (data.status === 'ready' && data.playbackId) {
                    // Update the active lesson and the course lessons list
                    const updatedLesson = { 
                        ...activeLesson, 
                        muxPlaybackId: data.playbackId, 
                        videoUrl: `mux:${data.playbackId}` 
                    };
                    setActiveLesson(updatedLesson);
                    setCourse((prev: any) => ({
                        ...prev,
                        lessons: prev.lessons.map((l: any) => l.id === activeLesson.id ? updatedLesson : l)
                    }));
                    clearInterval(interval);
                }
            } catch (err) {
                console.error('Polling error:', err);
            }
        }, 8000); // Check every 8 seconds

        return () => clearInterval(interval);
    }, [activeLesson, course?.id]);

    useEffect(() => {
        setIsVideoFinished(false);
        const currentProgress = progress.find(p => p.lessonId === activeLesson?.id);
        const savedTime = currentProgress?.watchedSec || 0;
        maxReachedTimeRef.current = savedTime;
        lastTimeRef.current = savedTime;
    }, [activeLesson?.id, progress]);


    const handleEnroll = async () => {
        if (enrolling) return;
        setEnrolling(true);
        try {
            const res = await fetch('/api/enroll', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ courseId: course.id })
            });
            if (res.ok) {
                setIsEnrolled(true);
                router.refresh();
            } else if (res.status === 401) {
                router.push('/login');
            } else {
                alert('Failed to enroll. Please try again.');
            }
        } catch (err) {
            console.error(err);
        } finally {
            setEnrolling(false);
        }
    };

    // Auto-enroll if the student starts watching a free lesson and isn't enrolled yet
    const handleAutoEnroll = () => {
        if (!isEnrolled && session?.user && !enrolling) {
            handleEnroll();
        }
    };

    const handlePaymentClick = async (provider: string) => {
        if (!session?.user) {
            router.push('/login');
            return;
        }
        setProcessingPayment(true);
        try {
            const res = await fetch('/api/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ courseId: course.id, provider })
            });
            const data = await res.json();
            if (data.url) {
                window.location.href = data.url;
            } else if (res.status === 401) {
                router.push('/login');
            } else {
                alert(data.error || 'Payment initialization failed.');
            }
        } catch (err) {
            console.error(err);
            alert('Payment error occurred.');
        } finally {
            setProcessingPayment(false);
        }
    };

    const handleManualSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!receiptFile || !course) return;

        setUploading(true);
        try {
            // Convert file to Base64
            const base64 = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result as string);
                reader.onerror = reject;
                reader.readAsDataURL(receiptFile);
            });

            // Submit directly to manual-payments with Base64 as the URL
            const res = await fetch('/api/manual-payments', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    courseId: course.id,
                    receiptUrl: base64
                })
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || 'Failed to submit manual payment');
            }

            setManualSuccess(true);
            setShowManualForm(false);
            setShowPaymentModal(false);
            toast.success('Receipt submitted! Admin will verify soon.');
        } catch (e: any) {
            toast.error(e.message);
        } finally {
            setUploading(false);
        }
    };

    const handleMarkComplete = async (e: React.MouseEvent) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (!activeLesson || !isEnrolled) return;

        const isCurrentlyCompleted = isLessonCompleted(activeLesson.id);
        const newCompletedStatus = !isCurrentlyCompleted;

        // --- OPTIMISTIC UPDATE ---
        const previousProgress = [...progress];

        // Update local state immediately
        setProgress(prev => {
            const existing = prev.find(p => p.lessonId === activeLesson.id);
            if (existing) {
                return prev.map(p => p.lessonId === activeLesson.id ? { ...existing, completed: newCompletedStatus } : p);
            }
            return [...prev, { lessonId: activeLesson.id, completed: newCompletedStatus, updatedAt: new Date().toISOString() }];
        });

        setUpdatingProgress(true);
        try {
            const res = await fetch('/api/progress', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    courseId: course.id,
                    lessonId: activeLesson.id,
                    completed: newCompletedStatus
                })
            });

            if (!res.ok) {
                throw new Error('Failed to update progress');
            }

            const updatedProgress = await res.json();
            // Optional: Sync with server data to ensure consistency (e.g. updatedAt timestamps)
            setProgress(prev => prev.map(p => p.lessonId === activeLesson.id ? updatedProgress : p));

            if (newCompletedStatus) {
                toast.success('Lesson Completed! +50 Points 🏆', {
                    duration: 4000,
                    style: { border: '1px solid #fbbf24', background: '#fffbeb', color: '#b45309' },
                });
            }

        } catch (err) {
            console.error('Error updating progress:', err);
            // --- ROLLBACK ON ERROR ---
            setProgress(previousProgress);
            alert('Failed to update progress. Reverting changes.');
        } finally {
            setUpdatingProgress(false);
        }
    };

    if (error) return notFound();
    if (loading || !course) {
        return (
            <div className={styles.page}>
                <div className={`${styles.skeleton} ${styles.skeletonHero}`} />
                <div className="container">
                    <div className={styles.layout}>
                        <div className={styles.main}>
                            <div className={`${styles.skeleton} ${styles.videoWrapper}`} />
                            <div className={`${styles.skeleton} ${styles.skeletonTitle}`} />
                            <div className={`${styles.skeleton} ${styles.skeletonText}`} />
                            <div className={`${styles.skeleton} ${styles.skeletonText}`} />
                        </div>
                        <div className={styles.sidebar}>
                            {[...Array(3)].map((_, i) => (
                                <div key={i} className={`${styles.skeleton} ${styles.skeletonSidebarCard}`} />
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    const isAdmin = session?.user && (session.user as any).role === 'admin';
    const isInstructor = session?.user && (session.user as any).role === 'instructor' && course?.instructorId === (session.user as any).id;
    const canWatch = (lesson: typeof activeLesson) => lesson.isFree || isSubscribed || isEnrolled || isAdmin || isInstructor;
    const isLessonCompleted = (lessonId: string) => progress.some(p => p.lessonId === lessonId && p.completed);

    // Calculate progress percentage
    const completedLessonsCount = course.lessons?.filter((l: any) => isLessonCompleted(l.id)).length || 0;
    const totalLessons = course.lessons?.length || 0;
    const progressPercentage = totalLessons > 0 ? Math.round((completedLessonsCount / totalLessons) * 100) : 0;

    const students = course._count?.enrollments || 0;
    const reviewsCount = course._count?.reviews || 0;
    const rating = 4.8; // Placeholder
    const tags = ['Education', course.category];
    const calculateTotalDuration = () => {
        if (!course?.lessons || course.lessons.length === 0) return '0 h 0 m';
        let totalMinutes = 0;
        course.lessons.forEach((lesson: any) => {
            if (!lesson.duration) return;
            const parts = lesson.duration.split(':').map(Number);
            if (parts.length === 3) {
                totalMinutes += parts[0] * 60 + parts[1];
            } else if (parts.length === 2) {
                totalMinutes += parts[0];
            } else if (parts.length === 1 && !isNaN(parts[0])) {
                totalMinutes += parts[0];
            }
        });
        
        const hours = Math.floor(totalMinutes / 60);
        const minutes = totalMinutes % 60;
        return hours > 0 ? `${hours} h ${minutes} m` : `${minutes} m`;
    };
    const durationStr = calculateTotalDuration();
    const instructorAvatar = '👨‍🏫'; // Placeholder

    // Parse multi-lingual description (Format assumption: "English text | Uzbek text" or separated by newlines)
    let localizedDescription = course.description || '';
    if (localizedDescription) {
        const parts = localizedDescription.includes('|')
            ? localizedDescription.split('|')
            : localizedDescription.split('\n').filter((p: string) => p.trim().length > 0);

        if (parts.length > 1) {
            // If language is Uzbek ('uz' or 'uz-UZ'), pick the second part, else the first part (English)
            if (language === 'uz') {
                localizedDescription = parts[1]?.trim() || parts[0]?.trim();
            } else if (language === 'ru') {
                localizedDescription = parts[2]?.trim() || parts[0]?.trim();
            } else {
                localizedDescription = parts[0]?.trim();
            }
        }
    }

    const renderLessonsList = (className = '') => (
        <div className={`${styles.lessonsList} ${className}`}>
            <h3 className={styles.lessonsTitle}>
                {t.courseDetail.courseContent}
                <span className={styles.lessonsCount}>{totalLessons} {t.courseDetail.lessons}</span>
            </h3>

            <div className={styles.lessons}>
                {course.lessons?.map((lesson: any, idx: number) => {
                    const isCompleted = isLessonCompleted(lesson.id);
                    const isPrevCompleted = idx === 0 || isLessonCompleted(course.lessons[idx - 1].id);
                    const isInstructorUnlocked = progress.some((p: any) => p.lessonId === lesson.id && p.unlockedByInstructor);
                    const isLockedSequentially = !isPrevCompleted && !isAdmin && !isInstructor && !isInstructorUnlocked;
                    const canAccess = canWatch(lesson) && !isLockedSequentially;

                    return (
                        <button
                            key={lesson.id}
                            className={`${styles.lessonItem} ${activeLesson?.id === lesson.id ? styles.lessonActive : ''} ${!canAccess ? styles.lessonLocked : ''}`}
                            onClick={() => canAccess && setActiveLesson(lesson)}
                            title={isLockedSequentially ? 'Please complete the previous lesson first' : ''}
                        >
                            <div className={styles.lessonNum}>{idx + 1}</div>
                            <div className={styles.lessonInfo}>
                                <div className={styles.lessonTitle}>{lesson.title}</div>
                                <div className={styles.lessonDuration}>{lesson.duration}</div>
                            </div>
                            <div className={styles.lessonStatus}>
                                {isCompleted ? (
                                    <span style={{ color: 'var(--primary-color)', fontWeight: 'bold' }}>✓</span>
                                ) : lesson.isFree ? (
                                    <span className={styles.freeTag}>{t.courseDetail.free}</span>
                                ) : isLockedSequentially ? (
                                    <span className={styles.lockIcon} style={{ opacity: 0.5 }}>🔒</span>
                                ) : canWatch(lesson) ? (
                                    <span>▶</span>
                                ) : (
                                    <span className={styles.lockIcon}>🔒</span>
                                )}
                            </div>
                        </button>
                    );
                })}
            </div>
        </div>
    );

    return (
        <div className={styles.page}>
            {/* Hero */}
            <div className={styles.hero}>
                <div className={styles.heroBg}>
                    <div className={styles.glowOrb1} />
                    <div className={styles.glowOrb2} />
                </div>
                <div className="container">
                    <div className={styles.heroContent}>
                        <Link href="/courses" className={styles.back}>{t.courseDetail.back}</Link>
                        <div className={styles.heroCat}>{course.category}</div>
                        <h1 className={styles.heroTitle}>{course.title}</h1>
                        <p className={styles.heroDesc}>{localizedDescription}</p>

                        <div className={styles.premiumInstructorPill}>
                            <div className={styles.instructorAvatar}>{instructorAvatar}</div>
                            <span className={styles.instructorName}>{course.instructor}</span>
                        </div>


                    </div>
                </div>
            </div>

            {/* Main Content */}
            <div className="container">
                <div className={styles.layout}>
                    {/* Left: Video Player + Lessons */}
                    <div className={styles.main}>
                        <div className={styles.videoSection}>
                            <div className={styles.videoWrapper}>
                                {activeLesson && (
                                    (() => {
                                        // Double check locking logic for the current active lesson
                                        const currentIndex = course.lessons.findIndex((l: any) => l.id === activeLesson.id);
                                        let isStrictlyLocked = false;
                                        if (currentIndex > 0 && !isAdmin && !isInstructor) {
                                            const previousLesson = course.lessons[currentIndex - 1];
                                            const prevCompleted = isLessonCompleted(previousLesson.id);
                                            const isInstructorUnlocked = progress.some((p: any) => p.lessonId === activeLesson.id && p.unlockedByInstructor);
                                            if (!prevCompleted && !isInstructorUnlocked) isStrictlyLocked = true;
                                        }

                                        const currentProgress = progress.find((p: any) => p.lessonId === activeLesson.id);
                                        const savedTime = currentProgress?.watchedSec || 0;

                                        if (isStrictlyLocked) {
                                            return (
                                                <div className={styles.locked} style={{ aspectRatio: '16/9' }}>
                                                    <div className={styles.lockIcon}>🔒</div>
                                                    <h3 className={styles.lockedTitle}>Dars qulflangan</h3>
                                                    <p className={styles.lockedDesc}>Ushbu darsni ko'rish uchun avvalgi darsni yakunlashingiz kerak.</p>
                                                </div>
                                            );
                                        }

                                        return canWatch(activeLesson) ? (
                                            (activeLesson.muxPlaybackId || (activeLesson.videoUrl && activeLesson.videoUrl.startsWith('mux:'))) ? (
                                                <MuxPlayer
                                                    ref={muxPlayerRef}
                                                    playbackId={activeLesson.muxPlaybackId || activeLesson.videoUrl.split(':')[1]}
                                                    metadata={{
                                                        video_id: activeLesson.id,
                                                        video_title: activeLesson.title,
                                                    }}
                                                    startTime={savedTime > 0 ? savedTime : undefined}
                                                    playbackRates={[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]}
                                                    streamType="on-demand"
                                                    playsInline={true}
                                                    primaryColor="#7c3aed"
                                                    accentColor="#06b6d4"
                                                    style={{ width: '100%', aspectRatio: '16/9', borderRadius: '12px', background: '#000' }}
                                                    onPlay={handleAutoEnroll}
                                                    onTimeUpdate={(e) => {
                                                        const currentTime = (e.target as any).currentTime;
                                                        if (!isAdmin && !isInstructor && !isLessonCompleted(activeLesson.id)) {
                                                            if (currentTime > maxReachedTimeRef.current + 2) {
                                                                (e.target as any).currentTime = maxReachedTimeRef.current;
                                                            } else {
                                                                maxReachedTimeRef.current = Math.max(maxReachedTimeRef.current, currentTime);
                                                            }
                                                        } else if (isLessonCompleted(activeLesson.id)) {
                                                            maxReachedTimeRef.current = Math.max(maxReachedTimeRef.current, currentTime);
                                                        }

                                                        // Sync watchedSec every 10 seconds
                                                        if (currentTime - lastSyncRef.current > 10) {
                                                            lastSyncRef.current = currentTime;
                                                            fetch('/api/progress', {
                                                                method: 'POST',
                                                                headers: { 'Content-Type': 'application/json' },
                                                                body: JSON.stringify({
                                                                    courseId: course.id,
                                                                    lessonId: activeLesson.id,
                                                                    watchedSec: Math.floor(maxReachedTimeRef.current)
                                                                })
                                                            }).catch(console.error);
                                                        }
                                                    }}
                                                    onEnded={() => {
                                                        setIsVideoFinished(true);
                                                        if (!isLessonCompleted(activeLesson.id)) {
                                                            handleMarkComplete(activeLesson.id);
                                                        }
                                                    }}
                                                >
                                                    {activeLesson.subtitleUrl && activeLesson.subtitleUrl.trim() !== '' && (
                                                        <track
                                                            label="English"
                                                            kind="subtitles"
                                                            srcLang="en"
                                                            src={activeLesson.subtitleUrl}
                                                            default
                                                        />
                                                    )}
                                                </MuxPlayer>
                                            ) : activeLesson.videoUrl && activeLesson.videoUrl.startsWith('/uploads/') ? (
                                                <video
                                                    ref={nativeVideoRef}
                                                    key={activeLesson.id}
                                                    controls
                                                    controlsList="nodownload"
                                                    onContextMenu={e => e.preventDefault()}
                                                    style={{ width: '100%', aspectRatio: '16/9', borderRadius: '12px', background: '#000', boxShadow: '0 20px 40px rgba(0,0,0,0.4)' }}
                                                    onPlay={handleAutoEnroll}
                                                    onLoadedMetadata={(e) => {
                                                        if (savedTime > 0) {
                                                            (e.target as any).currentTime = savedTime;
                                                        }
                                                    }}
                                                    onTimeUpdate={(e) => {
                                                        const currentTime = (e.target as any).currentTime;
                                                        if (!isAdmin && !isInstructor && !isLessonCompleted(activeLesson.id)) {
                                                            if (currentTime > maxReachedTimeRef.current + 2) {
                                                                (e.target as any).currentTime = maxReachedTimeRef.current;
                                                            } else {
                                                                maxReachedTimeRef.current = Math.max(maxReachedTimeRef.current, currentTime);
                                                            }
                                                        } else if (isLessonCompleted(activeLesson.id)) {
                                                            maxReachedTimeRef.current = Math.max(maxReachedTimeRef.current, currentTime);
                                                        }

                                                        if (currentTime - lastSyncRef.current > 10) {
                                                            lastSyncRef.current = currentTime;
                                                            fetch('/api/progress', {
                                                                method: 'POST',
                                                                headers: { 'Content-Type': 'application/json' },
                                                                body: JSON.stringify({
                                                                    courseId: course.id,
                                                                    lessonId: activeLesson.id,
                                                                    watchedSec: Math.floor(maxReachedTimeRef.current)
                                                                })
                                                            }).catch(console.error);
                                                        }
                                                    }}
                                                    onEnded={() => {
                                                        setIsVideoFinished(true);
                                                        if (!isLessonCompleted(activeLesson.id)) {
                                                            handleMarkComplete(activeLesson.id);
                                                        }
                                                    }}
                                                >
                                                    <source 
                                                        src={`${typeof window !== 'undefined' ? window.location.origin : ''}${activeLesson.videoUrl.replace('/uploads/', '/api/video/')}`} 
                                                        type={activeLesson.videoUrl.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4'}
                                                    />
                                                    {activeLesson.subtitleUrl && activeLesson.subtitleUrl.trim() !== '' && (
                                                        <track
                                                            label="English"
                                                            kind="subtitles"
                                                            srcLang="en"
                                                            src={activeLesson.subtitleUrl}
                                                            default
                                                        />
                                                    )}
                                                    Your browser does not support the video tag.
                                                </video>
                                            ) : activeLesson.videoUrl && activeLesson.videoUrl.startsWith('mux-upload') ? (
                                                <div className={styles.locked} style={{ aspectRatio: '16/9' }}>
                                                    <div className={styles.spinner}></div>
                                                    <h3 className={styles.lockedTitle}>Video Processing</h3>
                                                    <p className={styles.lockedDesc}>This video was just uploaded to Mux and is currently being encoded. Check back in a few minutes!</p>
                                                </div>
                                            ) : activeLesson.videoUrl && activeLesson.videoUrl.trim() !== '' ? (
                                                <iframe
                                                    className={styles.videoIframe}
                                                    src={activeLesson.videoUrl}
                                                    title={activeLesson.title}
                                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                                    allowFullScreen
                                                />
                                            ) : (
                                                <div className={styles.locked} style={{ aspectRatio: '16/9' }}>
                                                    <div className={styles.lockedIcon}>⏳</div>
                                                    <h3 className={styles.lockedTitle}>Not Uploaded</h3>
                                                    <p className={styles.lockedDesc}>The video for this lesson has not been uploaded yet.</p>
                                                </div>
                                            )
                                        ) : activeLesson ? (
                                            <div className={styles.locked}>
                                                <div className={styles.lockedIcon}>🔒</div>
                                                <h3 className={styles.lockedTitle}>{t.courseDetail.premiumContent}</h3>
                                                <p className={styles.lockedDesc}>{t.courseDetail.premiumDesc}</p>
                                                <Link href="/pricing" className="btn btn-primary">
                                                    {t.courseDetail.unlockPro}
                                                </Link>
                                            </div>
                                        ) : (
                                            <div className={styles.locked}>
                                                <p>No lessons available</p>
                                            </div>
                                        )
                                    })()
                                )}
                            </div>

                            {renderLessonsList(styles.mobileOnly)}

                            {activeLesson && (
                                <div className={styles.videoInfo}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                        <div>
                                            <h2 className={styles.videoTitle}>{activeLesson.title}</h2>
                                            <p className={styles.videoDesc}>{activeLesson.description}</p>
                                            <div className={styles.videoDuration}>⏱ {activeLesson.duration}</div>
                                        </div>
                                        {isEnrolled && canWatch(activeLesson) && (
                                            <button
                                                className={`btn ${isLessonCompleted(activeLesson.id) ? 'btn-secondary' : 'btn-primary'}`}
                                                onClick={handleMarkComplete}
                                                disabled={updatingProgress || (!isVideoFinished && !isAdmin && !isInstructor)}
                                                style={{ marginLeft: '1rem', flexShrink: 0, opacity: (!isVideoFinished && !isAdmin && !isInstructor && !isLessonCompleted(activeLesson.id)) ? 0.5 : 1 }}
                                                title={(!isVideoFinished && !isAdmin && !isInstructor) ? 'Please watch the video until the end to mark as complete' : ''}
                                            >
                                                {isLessonCompleted(activeLesson.id) ? '✓ Completed' : isVideoFinished ? 'Mark as Complete' : 'Watch to Complete'}
                                            </button>
                                        )}
                                    </div>

                                    {/* Render the AI-generated Lesson Text Content */}
                                    {activeLesson.content && (
                                        <div className={styles.lessonTextContent}>
                                            <ReactMarkdown>{activeLesson.content}</ReactMarkdown>
                                        </div>
                                    )}

                                    {/* 📝 In-Video Notes Panel */}
                                    {isEnrolled && canWatch(activeLesson) && (
                                        <VideoNotesPanel
                                            lessonId={activeLesson.id}
                                            courseId={course.id}
                                            getCurrentTime={getCurrentTime}
                                            getDuration={getDuration}
                                            seekTo={seekTo}
                                        />
                                    )}

                                    {/* AI-Generated Extra Resources */}
                                    {canWatch(activeLesson) && activeLesson.resources && activeLesson.resources.length > 0 && (
                                        <div style={{ marginTop: '24px' }}>
                                            <ResourceList resources={activeLesson.resources} />
                                        </div>
                                    )}

                                    {/* Homework Assignment Submission Section */}
                                    {isEnrolled && canWatch(activeLesson) && (
                                        <AssignmentSection 
                                            lessonId={activeLesson.id} 
                                            courseId={course.id} 
                                        />
                                    )}

                                    {/* Pre-Generated Lesson Quiz */}
                                    {canWatch(activeLesson) && activeLesson.quizzes && activeLesson.quizzes.length > 0 && (
                                        <div style={{ marginTop: '24px' }}>
                                            <QuizViewer quiz={activeLesson.quizzes[0]} />
                                        </div>
                                    )}

                                    {/* Dynamic On-Demand AI Practice Space */}
                                    {canWatch(activeLesson) && (!activeLesson.quizzes || activeLesson.quizzes.length === 0) && (
                                        <div className={styles.quizWrapper} style={{ marginTop: '24px' }}>
                                            <h3 className={styles.quizSectionTitle}>🤖 {t.ai.quiz.dynamicPractice}</h3>
                                            <AIQuizPlayer slug={course.slug} lessonId={activeLesson.id} />
                                        </div>
                                    )}

                                </div>
                            )}
                        </div>

                        <div className={styles.tags}>
                            {tags.map((tag, idx) => (
                                <span key={idx} className={styles.tag}>#{tag}</span>
                            ))}
                        </div>
                    </div>

                    {/* Sidebar */}
                    <div className={styles.sidebar}>
                        {/* Essential Stats Card */}
                        <div className={styles.statsCard}>
                            <div className={styles.statRow}>
                                <span className={styles.statLabel}>⏱ Duration</span>
                                <span className={styles.statValue}>{durationStr}</span>
                            </div>
                            <div className={styles.statRow}>
                                <span className={styles.statLabel}>📚 Level</span>
                                <span className={styles.statValue}>{course.level}</span>
                            </div>
                            <div className={styles.statRow}>
                                <span className={styles.statLabel}>📹 Lessons</span>
                                <span className={styles.statValue}>{totalLessons} lessons</span>
                            </div>
                        </div>
                        {!isEnrolled && (
                            <div className={styles.enrollCard} style={{ border: '2px solid #7c3aed', background: '#f5f3ff' }}>
                                <div className={styles.enrollFree} style={{ color: '#7c3aed' }}>🎁 Free Access</div>
                                <p className={styles.enrollDesc}>This course is currently <b>free for all students!</b> Start learning today.</p>
                                <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={handleEnroll} disabled={enrolling}>
                                    {enrolling ? 'Enrolling...' : 'Start Learning for Free'}
                                </button>
                            </div>
                        )}



                        {renderLessonsList(styles.desktopOnly)}

                        {isEnrolled && (
                            <div className={styles.enrollCard}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <h4 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>{t.courseDetail.yourProgress}</h4>
                                    <span style={{ fontWeight: 800, color: 'var(--primary)', fontSize: '16px' }}>{progressPercentage}%</span>
                                </div>
                                <div className={styles.premiumProgressTrack}>
                                    <div
                                        className={styles.premiumProgressFill}
                                        style={{ width: `${progressPercentage}%` }}
                                    />
                                </div>
                                <p className={styles.enrollDesc} style={{ margin: '14px 0 0', fontWeight: 500 }}>
                                    {t.courseDetail.lessonsCompleted(completedLessonsCount, totalLessons)}
                                </p>
                                {progressPercentage === 100 && (
                                    <button
                                        className="btn btn-primary"
                                        style={{ width: '100%', justifyContent: 'center', marginTop: '1rem', background: 'linear-gradient(135deg, #fbbf24, #f59e0b)', border: 'none', color: '#1e293b', fontWeight: 'bold' }}
                                        onClick={async () => {
                                            // Call API to ensure certificate is recorded
                                            await fetch('/api/certificates', {
                                                method: 'POST',
                                                headers: { 'Content-Type': 'application/json' },
                                                body: JSON.stringify({ courseId: course.id })
                                            });
                                            setShowCert(true);
                                        }}
                                    >
                                        🏆 View Certificate
                                    </button>
                                )}
                            </div>
                        )}

                        {isEnrolled && course.exams && course.exams.length > 0 && (
                            <div className={styles.enrollCard} style={{ border: '1px solid #c7d2fe', background: '#f5f7ff' }}>
                                <h4 style={{ margin: '0 0 12px', fontSize: '16px', fontWeight: 800, color: '#4338ca' }}>
                                    🎓 Course Exams
                                </h4>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    {course.exams.map((exam: any) => (
                                        <button 
                                            key={exam.id}
                                            className="btn btn-primary"
                                            style={{ width: '100%', justifyContent: 'center', fontSize: '13px', padding: '10px' }}
                                            onClick={() => router.push(`/exams/${exam.id}`)}
                                        >
                                            {exam.type === 'FINAL' ? '🏆 Final Exam' : '📝 Midterm Exam'}: {exam.title}
                                        </button>
                                    ))}
                                </div>
                                <p style={{ fontSize: '11px', color: '#6366f1', marginTop: '10px', fontWeight: 500 }}>
                                    * Note: You can only take these once.
                                </p>
                            </div>
                        )}

                        {/* Community Chat link */}
                        <Link
                            href={`/community/${course.id}`}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '8px',
                                padding: '12px 16px',
                                background: 'rgba(124, 58, 237, 0.08)',
                                border: '1px solid rgba(124, 58, 237, 0.2)',
                                borderRadius: '12px',
                                color: '#a78bfa',
                                textDecoration: 'none',
                                fontWeight: 600,
                                fontSize: '14px',
                                marginTop: '12px',
                                transition: 'background 0.15s',
                            }}
                        >
                            💬 Course Community Chat
                        </Link>
                    </div>
                </div>
            </div>

            {/* Reviews Section */}
            <div className="container" style={{ paddingBottom: '60px' }}>
                <ReviewsSection courseId={course.id} isEnrolled={isEnrolled} />
            </div>

            {/* Floating AI Tutor */}
            <AIAssistant
                context={`The student is currently viewing the course titled "${course.title}" (${course.category}). ${activeLesson ? `They are currently on the lesson: "${activeLesson.title}".` : ''}`}
                lessonId={activeLesson?.id}
                courseId={course.id}
            />

            {showCert && (
                <CertificateModal
                    courseName={course.title}
                    studentName={session?.user?.name || 'Dedicated Learner'}
                    instructorName={course.instructor}
                    date={new Date().toISOString()}
                    onClose={() => setShowCert(false)}
                />
            )}

            {showPaymentModal && (
                <div className={styles.modalOverlay} onClick={() => setShowPaymentModal(false)}>
                    <div className={styles.paymentModal} onClick={e => e.stopPropagation()}>
                        <div className={styles.paymentHeader}>
                            <h2>Select Payment Method</h2>
                            <p>Choose how you would like to secure your access to <strong>{course.title}</strong>.</p>
                        </div>

                        <div className={styles.paymentOptions}>
                            <button
                                className={`${styles.payBtn} ${styles.paymeBtn}`}
                                onClick={() => handlePaymentClick('payme')}
                                disabled={processingPayment}
                            >
                                <div className={styles.payIcon}>Payme</div>
                                <span>Pay with Payme</span>
                            </button>

                            <button
                                className={`${styles.payBtn} ${styles.clickBtn}`}
                                onClick={() => handlePaymentClick('click')}
                                disabled={processingPayment}
                            >
                                <div className={styles.payIcon}>CLICK</div>
                                <span>Pay with Click</span>
                            </button>

                            <button
                                className={`${styles.payBtn} ${styles.stripeBtn}`}
                                onClick={() => handlePaymentClick('stripe')}
                                disabled={processingPayment}
                            >
                                <div className={styles.payIcon}>💳</div>
                                <span>Visa / Mastercard</span>
                            </button>

                            <button
                                className={`${styles.payBtn} ${styles.manualBtn}`}
                                onClick={() => setShowManualForm(true)}
                                disabled={processingPayment}
                            >
                                <div className={styles.payIcon} style={{ color: '#10b981' }}>💵</div>
                                <span>Uzcard / Humo / Transfer</span>
                            </button>
                        </div>

                        {showManualForm && (
                            <form className={styles.manualForm} onSubmit={handleManualSubmit}>
                                <div className={styles.manualFormHeader}>
                                    <h3>Upload Payment Receipt</h3>
                                    <p>Please transfer the amount to our card and upload the screenshot here.</p>
                                    <div className={styles.bankDetails}>
                                        <strong>Card:</strong> 8600 0000 0000 0000<br/>
                                        <strong>Name:</strong> EduNationUz LLC
                                    </div>
                                </div>
                                
                                <input 
                                    type="file" 
                                    accept="image/*" 
                                    onChange={e => setReceiptFile(e.target.files?.[0] || null)}
                                    required
                                    className={styles.fileInput}
                                />
                                
                                <button 
                                    type="submit" 
                                    className="btn btn-primary" 
                                    style={{ width: '100%', justifyContent: 'center' }}
                                    disabled={uploading || !receiptFile}
                                >
                                    {uploading ? 'Uploading...' : 'Submit Receipt'}
                                </button>
                                
                                <button 
                                    type="button" 
                                    className={styles.backBtn}
                                    onClick={() => setShowManualForm(false)}
                                >
                                    ← Back to methods
                                </button>
                            </form>
                        )}

                        <button className={styles.closeModalBtn} onClick={() => setShowPaymentModal(false)}>
                            Cancel
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
