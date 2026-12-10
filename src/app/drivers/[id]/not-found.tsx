import { NotFoundState } from "@/components/NotFoundState";

export default function NotFound() {
  return (
    <NotFoundState
      title="Водія не знайдено"
      description="Можливо, запис видалено або посилання містить помилку. Поверніться до бази водіїв."
      backLabel="Повернутися до списку водіїв"
      backHref="/drivers"
    />
  );
}
