import { NotFoundState } from "@/components/NotFoundState";

export default function NotFound() {
  return (
    <NotFoundState
      title="Транспортний засіб не знайдено"
      description="Можливо, запис видалено або посилання містить помилку. Поверніться до бази автопарку."
      backLabel="Повернутися до парку"
      backHref="/fleet"
    />
  );
}
