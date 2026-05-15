export default function Home() {
  return (
    <main className="mx-auto flex min-h-full max-w-2xl flex-col gap-4 px-6 py-16 text-zinc-900 dark:text-zinc-100">
      <h1 className="text-3xl font-semibold tracking-tight">
        OMNI-COMM TEST v1.0
      </h1>
      <p className="text-lg text-zinc-600 dark:text-zinc-400">
        Omnichannel Telegram intake, Gemini replies, qualification, escalation,
        CRM (Bitrix24 / AmoCRM webhook), and manager commands. Configure via{" "}
        <code className="rounded bg-zinc-100 px-1 py-0.5 text-sm dark:bg-zinc-800">
          .env.local
        </code>{" "}
        (see <code className="rounded bg-zinc-100 px-1 py-0.5 text-sm dark:bg-zinc-800">.env.example</code>
        ).
      </p>
      <ul className="list-disc space-y-2 pl-5 text-zinc-700 dark:text-zinc-300">
        <li>
          Webhook:{" "}
          <code className="rounded bg-zinc-100 px-1 py-0.5 text-sm dark:bg-zinc-800">
            POST /api/telegram/webhook
          </code>
        </li>
        <li>
          Register bot commands:{" "}
          <code className="rounded bg-zinc-100 px-1 py-0.5 text-sm dark:bg-zinc-800">
            POST /api/telegram/setup
          </code>{" "}
          with header{" "}
          <code className="rounded bg-zinc-100 px-1 py-0.5 text-sm dark:bg-zinc-800">
            x-setup-secret: CRON_SECRET
          </code>
        </li>
        <li>
          Apply Supabase migration in SQL Editor, then{" "}
          <code className="rounded bg-zinc-100 px-1 py-0.5 text-sm dark:bg-zinc-800">
            npm run check:supabase
          </code>
        </li>
        <li>
          Repo:{" "}
          <a
            className="underline"
            href="https://github.com/ArtyCry12/NeoCar-AI-Manager"
            target="_blank"
            rel="noreferrer"
          >
            NeoCar-AI-Manager
          </a>
        </li>
      </ul>
    </main>
  );
}
