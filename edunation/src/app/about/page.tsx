'use client';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import styles from './page.module.css';

type Lang = 'en' | 'uz' | 'ru';
type Localized = Record<Lang, string>;

// Dates come from this repository's history. Please only add milestones that can be verified.
const milestones: { date: Localized; text: Localized }[] = [
    {
        date: { en: 'Feb 2026', uz: 'Fev 2026', ru: 'Фев 2026' },
        text: { en: 'Development of EduNationUz started', uz: 'EduNationUz ustida ish boshlandi', ru: 'Началась разработка EduNationUz' },
    },
    {
        date: { en: 'Mar 2026', uz: 'Mar 2026', ru: 'Мар 2026' },
        text: { en: 'Certificates, course communities and expert sessions added', uz: "Sertifikatlar, kurs hamjamiyatlari va ekspertlar bilan darslar qo'shildi", ru: 'Добавлены сертификаты, сообщества курсов и занятия с экспертами' },
    },
    {
        date: { en: 'Nov 2026', uz: 'Noy 2026', ru: 'Ноя 2026' },
        text: { en: 'Source code opened under the MIT license, and an AI tutor added for whole courses', uz: "Dastur kodi MIT litsenziyasi bilan ochildi, butun kurs bo'yicha AI yordamchi qo'shildi", ru: 'Исходный код открыт под лицензией MIT, добавлен ИИ-репетитор по всему курсу' },
    },
];

const team: { name: string; avatar: string; role: Localized; bio: Localized }[] = [
    {
        name: 'Bakhromjon Tulkinov',
        avatar: 'BT',
        role: { en: 'Founder', uz: 'Asoschi', ru: 'Основатель' },
        bio: { en: 'University lecturer and full-stack developer.', uz: "Universitet o'qituvchisi va full-stack dasturchi.", ru: 'Преподаватель университета и full-stack разработчик.' },
    },
];

export default function AboutPage() {
    const { t, language } = useLanguage();

    return (
        <div className={styles.page}>
            {/* Hero */}
            <section className={styles.hero}>
                <div className={styles.orb} />
                <div className="container">
                    <div className="section-label" style={{ margin: '0 auto 24px', width: 'fit-content' }}>
                        {t.about.label}
                    </div>
                    <h1 className={styles.title}>
                        <span className="gradient-text">{t.about.title}</span>
                    </h1>
                    <p className={styles.subtitle}>{t.about.subtitle}</p>
                </div>
            </section>

            {/* Mission */}
            <section className="section">
                <div className="container">
                    <div className={styles.missionGrid}>
                        <div className={styles.missionCard}>
                            <div className={styles.missionIcon}>🎯</div>
                            <h3>{t.about.missionTitle}</h3>
                            <p>{t.about.missionDesc}</p>
                        </div>
                        <div className={styles.missionCard}>
                            <div className={styles.missionIcon}>🚀</div>
                            <h3>{t.about.visionTitle}</h3>
                            <p>{t.about.visionDesc}</p>
                        </div>
                        <div className={styles.missionCard}>
                            <div className={styles.missionIcon}>💡</div>
                            <h3>{t.about.valuesTitle}</h3>
                            <p>{t.about.valuesDesc}</p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Timeline */}
            <section className={`section ${styles.timelineSection}`}>
                <div className="container">
                    <h2 className={styles.sectionTitle}>{t.about.journeyTitle}</h2>
                    <div className={styles.timeline}>
                        {milestones.map((m, i) => (
                            <div key={i} className={styles.milestone}>
                                <div className={styles.milestoneYear}>{m.date[language as Lang]}</div>
                                <div className={styles.milestoneDot} />
                                <div className={styles.milestoneText}>{m.text[language as Lang]}</div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Team */}
            <section className="section">
                <div className="container">
                    <h2 className={styles.sectionTitle}>{t.about.teamTitle}</h2>
                    <div className={styles.teamGrid}>
                        {team.map((member, i) => (
                            <div key={i} className={styles.teamCard}>
                                <div className={styles.teamAvatar}>{member.avatar}</div>
                                <h3 className={styles.teamName}>{member.name}</h3>
                                <div className={styles.teamRole}>{member.role[language as Lang]}</div>
                                <p className={styles.teamBio}>{member.bio[language as Lang]}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* CTA */}
            <section className={styles.ctaSection}>
                <div className="container">
                    <div className={styles.ctaBox}>
                        <h2 className={styles.ctaTitle}>{t.about.ctaTitle}</h2>
                        <p className={styles.ctaDesc}>{t.about.ctaDesc}</p>
                        <div className={styles.ctaBtns}>
                            <Link href="/login" className="btn btn-primary btn-lg">{t.about.getStarted}</Link>
                            <Link href="/courses" className="btn btn-secondary btn-lg">{t.about.browseCourses}</Link>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
}
