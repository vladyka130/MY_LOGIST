import { NotFoundState } from "@/components/NotFoundState";

export default function NotFound() {
  return (
    <NotFoundState
      title="Такої сторінки не існує"
      description="Перевірте адресу або поверніться на головну панель і продовжте роботу з модулями My-LOGIST."
      backLabel="До реєстру рейсів"
      backHref="/trips"
    />
  );
}
