import { AppLoadingState } from "@/components/AppLoadingState";

export default function Loading() {
  return <AppLoadingState title="Модуль «Фінанси»" kpis={4} rows={5} />;
}
