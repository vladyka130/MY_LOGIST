import { NotFoundState } from "@/components/NotFoundState";

export default function NotFound() {
  return (
    <NotFoundState
      title="Рейс не знайдено"
      description="Можливо, рейс видалено або посилання містить помилку. Поверніться до реєстру рейсів."
      backLabel="Повернутися до реєстру рейсів"
      backHref="/trips"
    />
  );
}
