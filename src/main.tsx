import { createRoot } from "react-dom/client";
import { ClipboardCheck } from "lucide-react";
import { ConfirmDialogProvider } from "@/components/confirm-dialog";
import { HomePage } from "@/pages/home";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <ConfirmDialogProvider>
    <div className="flex min-h-screen flex-col">
      <a href="#workspace" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-3">Skip to workspace</a>
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-[100rem] items-center gap-3 px-4 py-4 sm:px-8">
          <span className="grid size-9 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground"><ClipboardCheck aria-hidden="true" size={19} /></span>
          <span className="text-sm font-semibold">Polling Station Results Review</span>
        </div>
      </header>
      <main id="workspace" tabIndex={-1} className="flex flex-1 flex-col bg-muted/40">
        <HomePage />
      </main>
    </div>
  </ConfirmDialogProvider>,
);
