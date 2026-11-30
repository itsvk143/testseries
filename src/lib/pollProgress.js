import {
    evaluatePollAttempt as coreEvaluatePollAttempt,
    recordPollSubmission as coreRecordPollSubmission
} from './pollCore.mjs';
import { canonicalizeLatex, normalizeCorrectOption } from './questionFormatter';

export {
    escapeRegex,
    buildEmailRegex,
    ensurePollProgressIndexes,
    formatProgressRecord,
    fetchStudentProgressMap,
    lookupPollProgress,
    getSubjectChaptersMetadata,
    validatePollSubmissionPayload
} from './pollCore.mjs';

export function evaluatePollAttempt(opts) {
    return coreEvaluatePollAttempt({
        ...opts,
        canonicalizeText: canonicalizeLatex,
        normalizeAnswer: normalizeCorrectOption
    });
}

export function recordPollSubmission(opts) {
    return coreRecordPollSubmission({
        ...opts,
        canonicalizeText: canonicalizeLatex,
        normalizeAnswer: normalizeCorrectOption
    });
}
