import { useEngineEvents } from "@/hooks/useEngineEvents";
import { MainLayout } from "@/layouts/MainLayout";
import { HomePage } from "@/pages/HomePage";

export function App() {
  useEngineEvents();

  return (
    <MainLayout>
      <HomePage />
    </MainLayout>
  );
}
