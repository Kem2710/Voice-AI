"use client";
import { StatusPanel } from "@/components/UiState";
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) { return <StatusPanel code={500} onRetry={reset}/>; }
