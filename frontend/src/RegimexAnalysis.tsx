import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { analysisMessage, analysisStateLabels, RegimexApi } from "./regimexApi";
import { pending, RegimexController } from "./regimexController";
import { RegimexResult } from "./RegimexResult";
import { RegimexHistory } from "./RegimexHistory";
import { analysisLink } from "./regimexLink";
import { RegimexSubmissions } from "./regimexSubmissions";

type Props = {
  ownerId: number;
  simulationId: number;
  runId: number;
  token: string;
  requestedAnalysisId?: string;
  requestedInstrumentId?: string | null;
};

export function RegimexAnalysis({ ownerId, simulationId, runId, token, requestedAnalysisId, requestedInstrumentId }: Props) {
  const api = useMemo(() => new RegimexApi(simulationId, runId, token),
    [simulationId, runId, token]);
  const submissions = useMemo(() => new RegimexSubmissions(ownerId, simulationId, runId), [ownerId, simulationId, runId]);
  const controller = useMemo(() => new RegimexController(api, undefined, undefined, requestedAnalysisId, submissions),
    [api, requestedAnalysisId, submissions]);
  const [choice, setChoice] = useState<{ analysisId: string; instrumentId: string } | null>(null);
  const view = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  useEffect(() => {
    controller.start();
    return () => controller.stop();
  }, [controller]);

  const analysis = view.status?.analysis ?? null;
  const instrumentId = requestedInstrumentId ?? (choice?.analysisId === analysis?.analysis_id ? choice?.instrumentId : null)
    ?? view.preview?.instruments[0]?.id ?? null;
  const verifiedInstrumentId = view.preview?.instruments.some((item) => item.id === instrumentId) ? instrumentId : null;
  useEffect(() => {
    if (requestedAnalysisId && analysis && analysis.analysis_id !== requestedAnalysisId) {
      // An explicit retry creates a new resource; the address must follow that accepted analysis.
      window.location.hash = analysisLink({ simulationId, runId, analysisId: analysis.analysis_id,
        instrumentId: verifiedInstrumentId });
    }
  }, [requestedAnalysisId, analysis, simulationId, runId, verifiedInstrumentId]);

  if (!requestedAnalysisId && !view.exportAvailable && !view.confirmationRequired
    && (view.status?.enabled === false || (!view.status && !view.error))) return null;
  const panelTitle = view.status?.enabled === false && !requestedAnalysisId ? "Данные запуска" : "Анализ Regimex";
  const active = pending(analysis);
  const reportUnavailable = analysis?.state === "succeeded" && !analysis.report_available;
  const canSubmit = view.status?.enabled && view.status.eligible && !active && analysis?.state !== "succeeded";
  const busy = view.loading || view.submitting;
  const badge = analysis?.state === "succeeded" ? "completed"
    : analysis?.state === "failed" ? "failed" : analysis?.state === "cancelled" ? "stopped" : "running";

  function selectAnalysis(id: string) {
    window.location.hash = analysisLink({ simulationId, runId, analysisId: id, instrumentId: verifiedInstrumentId });
  }

  function selectInstrument(id: string) {
    if (!analysis || !view.preview?.instruments.some((item) => item.id === id)) return;
    setChoice({ analysisId: analysis.analysis_id, instrumentId: id });
    if (requestedAnalysisId) window.location.hash = analysisLink({ simulationId, runId,
      analysisId: analysis.analysis_id, instrumentId: id });
  }

  return <section className="panel regimex-panel" aria-label={panelTitle}>
    <div className="panel-heading monitor-toolbar">
      <h2>{panelTitle}</h2>
      {analysis && <span className={`run-status ${badge}`} role="status">
        {analysisStateLabels[analysis.state]}
      </span>}
    </div>

    {view.status?.enabled && view.status.eligible
      && <RegimexHistory api={api} selected={analysis} select={selectAnalysis} />}
    {requestedAnalysisId && view.loading && <p className="panel-note" role="status">Открываем сохранённый анализ…</p>}
    {view.status?.enabled === false && requestedAnalysisId && <p className="form-error" role="alert">Regimex сейчас отключён. Сохранённый анализ недоступен.</p>}
    {view.status && !view.status.eligible && <p className="panel-note">{view.status.reason ?? "Этот запуск недоступен для анализа."}</p>}
    {analysis?.failure && <p className="form-error" role="alert">{analysisMessage(analysis.failure.code, analysis.failure.message)}</p>}
    {view.error && <p className="form-error" role="alert">{view.error}</p>}
    {view.confirmationRequired && !view.error && <p className="panel-note">Подтверждение запуска не получено. Повторите исходный запрос.</p>}
    {(view.submitting || view.confirmationRequired) && submissions.memoryOnly && <p className="panel-note">Хранилище вкладки недоступно. Дождитесь ответа или повторите запрос до перезагрузки страницы.</p>}
    {view.downloadError && <p className="form-error" role="alert">{view.downloadError}</p>}
    {reportUnavailable && <p className="panel-note">HTML-отчёт для этого анализа не сохранён.</p>}
    {view.pollingPaused && active && !view.error && <p className="panel-note">Автообновление приостановлено. Проверьте состояние вручную.</p>}

    {view.previewLoading && <p className="panel-note" aria-live="polite">Загружаем классификацию…</p>}
    {view.previewError && <div className="form-error" role="alert">
      {view.previewError}{" "}
      <button className="text-button" type="button" disabled={view.previewLoading}
        onClick={() => { void controller.refreshPreview(); }}>Повторить загрузку</button>
    </div>}
    {analysis?.state === "succeeded" && view.preview?.analysisId === analysis.analysis_id
      && <RegimexResult key={view.preview.analysisId} preview={view.preview} instrumentId={instrumentId}
        onInstrumentChange={selectInstrument} />}

    {(view.exportAvailable || active || view.error || view.confirmationRequired) && <div className="card-actions regimex-actions">
      {canSubmit && <button className="primary-button" disabled={busy}
        onClick={() => { void controller.submit(); }} type="button">
        {view.submitting ? "Отправляем…" : view.confirmationRequired ? "Повторить запрос запуска"
          : analysis ? "Повторить анализ" : "Анализировать"}
      </button>}
      {analysis?.state === "succeeded" && analysis.report_available && <button className="secondary-button"
        disabled={view.downloading !== null} onClick={() => { void controller.download("report"); }} type="button">
        {view.downloading === "report" ? "Скачиваем…" : "Скачать отчёт"}
      </button>}
      {(!view.confirmationRequired || !view.status?.enabled || !view.status.eligible)
        && (active || view.error || view.pollingPaused || view.confirmationRequired) && <button className="secondary-button"
        disabled={busy} onClick={() => { void controller.refresh(); }} type="button">
        {view.loading ? "Проверяем…" : "Проверить состояние"}
      </button>}
      {view.exportAvailable && <button className="text-button" disabled={view.downloading !== null}
        onClick={() => { void controller.download("export"); }} type="button">
        {view.downloading === "export" ? "Скачиваем…" : "Скачать данные"}
      </button>}
      {analysis && <a className="regimex-analysis-link" href={analysisLink({ simulationId, runId,
        analysisId: analysis.analysis_id, instrumentId: verifiedInstrumentId })}>Ссылка на анализ</a>}
    </div>}
  </section>;
}
