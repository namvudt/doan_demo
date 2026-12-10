import type { FormEvent, ReactNode } from "react";
import type {
  EventView,
  FeedbackBody,
  MetricsView,
  ResultView,
  RetrievedSource,
  RunView,
  StepsView,
  WorkflowView,
} from "../../../api/schema";

export type PreviewRun = {
  id: string;
  question: string;
  answer: string;
  heritageId?: string;
  imageName?: string;
  followUps?: Array<{ question: string; answer: string }>;
  createdAt: string;
  status: "reviewed" | "insufficient_evidence";
  stages: Array<{
    id: string;
    title: string;
    status: "completed" | "skipped";
    summary: string;
  }>;
};

export type ApiRunState = {
  run?: RunView;
  events: EventView[];
  result?: ResultView;
  sources: RetrievedSource[];
  steps?: StepsView;
  metrics?: MetricsView;
  feedback?: FeedbackBody;
  workflow?: WorkflowView;
  loading: boolean;
  error?: string;
};

export type ChatComposerProps = {
  question: string;
  onQuestionChange: (question: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  questionLabel?: string;
  placeholder?: string;
  maxLength?: number;
  imageUrl?: string;
  imageAlt?: string;
  imageName?: string;
  imageHint?: string;
  imageBusy?: boolean;
  onFileChange: (file: File | null) => void;
  onRemoveImage?: () => void;
  maxUploadBytes?: number;
  sourceControl?: ReactNode;
  context?: ReactNode;
  audience?: {
    value: "tourist" | "student";
    onChange: (audience: "tourist" | "student") => void;
  };
  notice?: ReactNode;
  error?: string;
  auxiliaryAction?: ReactNode;
  busy?: boolean;
  disabled?: boolean;
  submitLabel?: string;
  busyLabel?: string;
  suggestions?: string[];
};

export type HeritageQARating = "helpful" | "needs_review";
