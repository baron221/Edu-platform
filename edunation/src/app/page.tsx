'use client';
import { useState, useEffect, useRef } from 'react';
// Force redeploy to fix 404 on root
import Link from 'next/link';
import CourseCard, { CourseDB } from '@/components/CourseCard';
import { plans } from '@/lib/data';
import { useLanguage } from '@/context/LanguageContext';
import styles from './page.module.css';
import { useCountUp, useInView } from '@/hooks/useCountUp';

function formatUZS(price: number, currLabel: string) {
  if (price === 0) return '';
  return `${price.toLocaleString('ru-RU')} ${currLabel}`;
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M+`;
  if (n >= 1_000) return `${Math.floor(n / 1_000)}K+`;
  return n.toString();
}

interface SiteStats {
  totalStudents: number;
  totalCourses: number;
  totalInstructors: number;
  totalLessons: number;
  avgRating: number;
  totalReviews: number;
  satisfactionRate: number | null;
  lastCompletedCourseTitle: string | null;
  recentCourseTitle: string | null;
  recentCourseCategory: string | null;
  totalEnrollments: number;
  recentEnrollCount: number;
}

// Individual animated stat counter. Shows a dash until the real number is known.
function StatCounter({ target, suffix = '', label }: { target: number | null; suffix?: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref as React.RefObject<HTMLElement>);
  const value = useCountUp(target ?? 0, 2000, inView);
  return (
    <div ref={ref} className={styles.statItem}>
      <div className={styles.statValue}>{target === null ? '—' : `${formatCount(value)}${suffix}`}</div>
      <div className={styles.statLabel}>{label}</div>
    </div>
  );
}

// Live indicator dot
function LiveDot() {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#10b981', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
      <span style={{
        width: 7, height: 7, borderRadius: '50%', background: '#10b981',
        display: 'inline-block', animation: 'pulse 2s infinite',
        boxShadow: '0 0 0 0 rgba(16,185,129,0.4)'
      }} />
      Live
    </span>
  );
}

export default function HomePage() {
  const { t } = useLanguage();
  const [featuredCourses, setFeaturedCourses] = useState<CourseDB[]>([]);
  const [stats, setStats] = useState<SiteStats | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // Fetch courses once
  useEffect(() => {
    fetch('/api/courses')
      .then(r => r.json())
      .then((data: CourseDB[]) => {
        setFeaturedCourses(data.slice(0, 3));
      });
  }, []);

  // Fetch stats + poll every 30s for realtime
  const fetchStats = () => {
    fetch('/api/stats')
      .then(r => r.json())
      .then((d: SiteStats) => { setStats(d); setLastUpdated(new Date()); })
      .catch(() => { });
  };

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 30_000);
    return () => clearInterval(interval);
  }, []);

  // Derived display values
  const studentCount = stats?.totalStudents ?? 0;
  const courseCount = stats?.totalCourses ?? 0;
  const avgRating = stats?.avgRating ?? 0;
  const totalReviews = stats?.totalReviews ?? 0;
  const recentCompleted = stats?.lastCompletedCourseTitle;
  const enrollCount = stats?.totalEnrollments ?? 0;
  const weeklyEnrolled = stats?.recentEnrollCount ?? 0;

  return (
    <div className={styles.page}>
      {/* ========== HERO ========== */}
      <section className={styles.hero}>
        <div className={styles.orb1} />
        <div className={styles.orb2} />
        <div className={styles.orb3} />
        <div className={styles.grid} />

        <div className="container">
          <div className={styles.heroContent}>
            <div className={styles.heroBadge}>
              <span>🚀</span>
              {studentCount > 0 ? t.home.heroBadgeUsers(formatCount(studentCount)) : t.home.heroBadge}
            </div>

            <h1 className={styles.heroTitle}>
              {t.home.heroTitle1}{' '}
              <span className="gradient-text">{t.home.heroTitleGrad}</span>
            </h1>

            <p className={styles.heroSubtitle}>{t.home.heroSubtitle}</p>

            <div className={styles.heroCta}>
              <Link href="/courses" className="btn btn-primary btn-lg">
                {t.home.browseCourses}
              </Link>
              <Link href="/pricing" className="btn btn-secondary btn-lg">
                {t.home.viewPlans}
              </Link>
            </div>

            {totalReviews > 0 && (
              <div className={styles.socialProof}>
                <p>
                  <strong>{avgRating}/5</strong>{' '}
                  {t.home.ratingText(totalReviews.toLocaleString())}
                </p>
              </div>
            )}
          </div>

          {/* Hero Visual */}
          <div className={styles.heroVisual}>
            {stats?.recentCourseTitle && (
              <div className={styles.floatingCard1}>
                <div className={styles.fcIcon}>🎯</div>
                <div>
                  <div className={styles.fcLabel}>{t.home.todayGoal}</div>
                  <div className={styles.fcValue}>{stats.recentCourseTitle.slice(0, 22)}</div>
                  <div className="progress-bar" style={{ marginTop: '8px' }}>
                    <div className="progress-fill" style={{ width: '68%' }} />
                  </div>
                  <div className={styles.fcSub}>{t.home.goalProgress}</div>
                </div>
              </div>
            )}

            {recentCompleted && (
              <div className={styles.floatingCard2}>
                <div className={styles.fcIcon2}>🏆</div>
                <div>
                  <div className={styles.fcLabel}>{t.home.congrats}</div>
                  <div className={styles.fcValue}>{t.home.courseCompleted}</div>
                  <div className={styles.fcSub}>{recentCompleted.slice(0, 28)}</div>
                </div>
              </div>
            )}

            {courseCount > 0 && (
              <div className={styles.floatingCard3}>
                <div className={styles.fcBig}>{formatCount(courseCount)}</div>
                <div className={styles.fcLabel}>{t.home.videoCourses}</div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ========== STATS (REAL & ANIMATED) ========== */}
      <section className={styles.statsSection}>
        <div className="container">
          {/* Live indicator */}
          <div style={{ textAlign: 'center', marginBottom: '16px' }}>
            <LiveDot />
            {lastUpdated && (
              <span style={{ color: '#475569', fontSize: '11px', marginLeft: 8 }}>
                Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
          </div>

          <div className={styles.statsGrid}>
            <StatCounter
              target={stats?.totalStudents ?? null}
              label={t.stats[0].label}
            />
            <StatCounter
              target={stats?.totalCourses ?? null}
              label={t.stats[1].label}
            />
            <StatCounter
              target={stats?.totalInstructors ?? null}
              label={t.stats[2].label}
            />
            <StatCounter
              target={stats?.satisfactionRate ?? null}
              suffix="%"
              label={t.stats[3].label}
            />
          </div>

          {/* Extra live insight */}
          {weeklyEnrolled > 0 && (
            <div style={{ textAlign: 'center', marginTop: 20, color: '#64748b', fontSize: 13 }}>
              🔥 <strong style={{ color: '#7c3aed' }}>{weeklyEnrolled}</strong> new enrollments this week
            </div>
          )}
        </div>
      </section>



      {/* ========== FEATURES ========== */}
      <section className={`section ${styles.featuresSection}`}>
        <div className={styles.featuresBg} />
        <div className="container">
          <div style={{ textAlign: 'center', marginBottom: '60px' }}>
            <div className="section-label" style={{ margin: '0 auto 20px' }}>{t.home.whyLabel}</div>
            <h2 className="section-title">
              {t.home.whyTitle1} <span className="gradient-text">{t.home.whyTitleGrad}</span>
            </h2>
          </div>

          <div className="grid-3">
            {(t.home.features as { icon: string; title: string; desc: string }[]).map((f, i) => (
              <div key={i} className={styles.featureCard}>
                <div className={styles.featureIcon}>{f.icon}</div>
                <h3 className={styles.featureTitle}>{f.title}</h3>
                <p className={styles.featureDesc}>{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ========== POPULAR COURSES ========== */}
      <section className="section">
        <div className="container">
          <div className={styles.sectionHead}>
            <div>
              <div className="section-label">{t.home.popularLabel}</div>
              <h2 className="section-title">
                {t.home.popularTitle1} <span className="gradient-text">{t.home.popularTitleGrad}</span>
              </h2>
            </div>
            <Link href="/courses" className="btn btn-outline">{t.home.seeAll}</Link>
          </div>

          <div className={styles.scrollContainer}>
            <div className={styles.scrollContent}>
              {featuredCourses.map(course => (
                <div key={course.id} className={styles.scrollItem}>
                  <CourseCard course={course} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ========== PRICING PREVIEW ========== */}
      <section className={`section ${styles.pricingSection}`}>
        <div className="container">
          <div style={{ textAlign: 'center', marginBottom: '60px' }}>
            <div className="section-label" style={{ margin: '0 auto 20px' }}>{t.home.pricingLabel}</div>
            <h2 className="section-title">
              {t.home.pricingTitle1} <span className="gradient-text">{t.home.pricingTitleGrad}</span>
            </h2>
            <p className="section-subtitle" style={{ margin: '0 auto' }}>{t.home.pricingSubtitle}</p>
          </div>

          <div className={styles.pricingCards}>
            {plans.map(plan => (
              <div
                key={plan.id}
                className={`${styles.pricingCard} ${plan.popular ? styles.pricingPopular : ''}`}
                style={{ '--plan-color': plan.color } as React.CSSProperties}
              >
                {plan.popular && <div className={styles.popularBadge}>Most Popular</div>}
                <div className={styles.planName}>{plan.name}</div>
                <div className={styles.planPrice}>
                  {plan.price === 0
                    ? <span className={styles.planAmount}>{t.shared.free}</span>
                    : <><span className={styles.planAmount}>{formatUZS(plan.price, t.shared.currency)}</span><span className={styles.planPer}>{t.shared.mo}</span></>
                  }
                </div>
                <ul className={styles.planFeatures}>
                  {(plan.features as string[]).slice(0, 4).map((f, i) => (
                    <li key={i}><span className={styles.checkIcon}>✓</span>{f}</li>
                  ))}
                </ul>
                <Link
                  href={plan.id === 'enterprise' ? '/about' : '/login'}
                  className={`btn ${plan.popular ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ width: '100%', justifyContent: 'center', marginTop: '24px' }}
                >
                  {t.planCta[plan.ctaKey as 'free' | 'pro' | 'enterprise']}
                </Link>
              </div>
            ))}
          </div>

          <div style={{ textAlign: 'center', marginTop: '32px' }}>
            <Link href="/pricing" className="btn btn-outline">{t.home.compareFeatures}</Link>
          </div>
        </div>
      </section>

      {/* ========== CTA BANNER ========== */}
      <section className={styles.ctaBanner}>
        <div className={styles.ctaOrb} />
        <div className="container">
          <div className={styles.ctaContent}>
            <h2 className={styles.ctaTitle}>
              {t.home.ctaTitle1} <span className="gradient-text">{t.home.ctaTitleGrad}</span>
            </h2>
            <p className={styles.ctaSubtitle}>
              {enrollCount > 0 && courseCount > 0
                ? t.home.ctaSubtitleLive(formatCount(enrollCount), formatCount(courseCount))
                : t.home.ctaSubtitle}
            </p>
            <div className={styles.ctaButtons}>
              <Link href="/login" className="btn btn-primary btn-lg">{t.home.startLearning}</Link>
              <Link href="/courses" className="btn btn-secondary btn-lg">{t.home.browseCoursesCta}</Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
