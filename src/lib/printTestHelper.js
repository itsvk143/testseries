export function formatExamDisplayName(exam, testId) {
    const raw = (exam || '').toLowerCase();
    const idUpper = (testId || '').toUpperCase();
    if (raw.includes('jee-adv') || idUpper.includes('JEE-ADV') || idUpper.includes('ADVANCED')) {
        return 'JEE Advanced';
    }
    if (raw.includes('jee') || idUpper.startsWith('JEE')) {
        return 'JEE Main';
    }
    if (raw.includes('bitsat') || idUpper.startsWith('BITSAT')) {
        return 'BITSAT';
    }
    return 'NEET (UG)';
}

function cleanSlugPart(slug) {
    return (slug || '')
        .replace(/-/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function resolvePrintHeading({ test, testId, exam, questions }) {
    const id = testId || test?.id || test?.testId || '';
    const idUpper = id.toUpperCase();
    const examLabel = formatExamDisplayName(exam, id);
    const isJee = examLabel.startsWith('JEE');

    // 1. Subtopic Test
    if (test?.type === 'SUBTOPIC' || idUpper.includes('-SUBTOPIC')) {
        const subtopic = test?.subtopic || questions?.[0]?.subtopic || questions?.[0]?.subTopic;
        if (subtopic) return isJee ? `${examLabel} — ${subtopic}` : subtopic;
        const parts = id.split('-');
        const tail = cleanSlugPart(parts.slice(3).join(' '));
        return tail || `${examLabel} Subtopic Test`;
    }

    // 2. Chapterwise Test
    if (test?.type === 'CHAPTER' || idUpper.includes('-CHAPTER-')) {
        const chapter = test?.chapter || questions?.[0]?.chapter || test?.title;
        const testMatch = id.match(/-TEST-(\d+)$/i);
        const suffix = testMatch ? ` — Practice Test ${testMatch[1]}` : '';
        if (chapter) {
            const cleanTitle = chapter.replace(/\s*\((Class|class)\s*(11|12)\)/gi, '').trim();
            const hasSuffix = /practice test|test \d+/i.test(cleanTitle);
            const base = hasSuffix ? cleanTitle : `${cleanTitle}${suffix}`;
            return isJee && !base.toUpperCase().startsWith('JEE') ? `${examLabel} — ${base}` : base;
        }
        const parts = id.replace(/^(neet|jee-mains|jee|bitsat)-CHAPTER-/i, '').replace(/-(11|12)(-TEST-\d+)?$/i, '');
        return cleanSlugPart(parts) + suffix;
    }

    // 3. Subjectwise Test
    if (test?.type === 'SUBJECT' || idUpper.includes('-SUBJECT-')) {
        const subject = test?.subject || questions?.[0]?.subject;
        const title = test?.title && test.title !== id ? test.title : null;
        const base = title || subject || 'Subjectwise Test';
        return isJee && !base.toUpperCase().startsWith('JEE') ? `${examLabel} — ${base}` : base;
    }

    // 4. Part Test
    if (test?.type === 'PART' || idUpper.includes('-PART-')) {
        if (test?.title && test.title !== id) {
            return isJee && !test.title.toUpperCase().startsWith('JEE') ? `${examLabel} ${test.title}` : test.title;
        }
        const numMatch = id.match(/(\d+)$/);
        return `${examLabel} Part Test${numMatch ? ` ${numMatch[1]}` : ''}`;
    }

    // 5. Mock / Full Test
    if (test?.type === 'MOCK' || idUpper.includes('-MOCK-')) {
        if (test?.title && test.title !== id) {
            return isJee && !test.title.toUpperCase().startsWith('JEE') ? `${examLabel} ${test.title}` : test.title;
        }
        const numMatch = id.match(/(\d+)$/);
        return `${examLabel} Mock Test${numMatch ? ` ${numMatch[1]}` : ''}`;
    }

    // 6. Live / Sunday / PYQ / Fallback
    if (test?.title && test.title !== id) {
        return isJee && !test.title.toUpperCase().startsWith('JEE') ? `${examLabel} — ${test.title}` : test.title;
    }

    const numMatch = id.match(/(\d+)$/);
    if (idUpper.includes('-LIVE-') || idUpper.includes('-SUNDAY-')) {
        return `${examLabel} Live Test${numMatch ? ` ${numMatch[1]}` : ''}`;
    }
    if (idUpper.includes('-PYQ-')) {
        return `${examLabel} PYQ Test${numMatch ? ` ${numMatch[1]}` : ''}`;
    }

    return `${examLabel} Examination Paper`;
}
