/**
 * Interfaces y modelos TypeScript fuertemente tipados para PhotoExams.
 */

export interface SyllabusRecord {
  id: string;
  content: string;
  user_id: string;
  created_at: string;
  updated_at: string;
}

export interface SyllabusUpsertPayload {
  user_id: string;
  content: string;
  updated_at?: string;
}

export interface FeedbackErrorItem {
  original: string;
  corrected: string;
  explanation: string;
}

export interface FeedbackSuggestionItem {
  advice: string;
  example?: string;
}

export interface QuestionReviewItem {
  title: string;
  studentAnswer: string;
  correction: string;
  simplePhrases: string[];
  suggestedVocab: string[];
}

export interface TopicEvaluationRow {
  topic: string;
  howApplied: string;
  simpleCorrection: string;
}

export interface AiFeedback {
  hasErrors: boolean;
  noErrorsMessage: string;
  errores: FeedbackErrorItem[];
  aciertos: string[];
  sugerencias: FeedbackSuggestionItem[];
  questionReviews?: QuestionReviewItem[];
  topicGrid?: TopicEvaluationRow[];
  transcript?: string;
  rawMarkdown?: string;
}

export interface PracticeRecord {
  id: string;
  user_id: string;
  image_url: string;
  generated_questions: string[];
  user_answer: string;
  ai_feedback: string;
  created_at: string;
}

export interface PracticeInsertPayload {
  user_id: string;
  image_url: string;
  generated_questions: string[];
  user_answer: string;
  ai_feedback: string;
}

export interface VocabularyItem {
  word: string;
  meaning: string;
  example: string;
}

export interface GenerateQuestionsResponse {
  questions: string[];
  personalQuestions?: string[];
  vocabulary?: VocabularyItem[];
  modelUsed?: string;
}

export interface EvaluateAnswerResponse {
  feedback: AiFeedback;
  modelUsed?: string;
}

export interface TranscribeAudioResponse {
  transcript: string;
  modelUsed?: string;
}

export interface ActivePracticeSession {
  sessionKey: string;
  syllabusContent: string;
  imageUrl: string;
  resolvedImageUrl?: string;
  imageBase64?: string;
  imageMimeType?: string;
  questions: string[];
  personalQuestions?: string[];
  vocabulary?: VocabularyItem[];
  userAnswer: string;
  feedback: AiFeedback | null;
  savedPracticeId: string | null;
  savedCreatedAt: string | null;
}

export interface AuthUserState {
  id: string;
  email: string | null;
  isAnonymous: boolean;
}
