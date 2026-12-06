import "dotenv/config";
import { startWhatsAppWorker } from "@/workers/whatsapp.worker";
import { startEmailWorker } from "@/workers/email.worker";

async function main() {
  console.log("[Marketing Hub Worker] Starting BullMQ workers...");
  const waWorker = startWhatsAppWorker();
  const emailWorker = startEmailWorker();

  const shutdown = async () => {
    console.log("[Marketing Hub Worker] Shutting down gracefully...");
    await Promise.all([waWorker.close(), emailWorker.close()]);
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[Marketing Hub Worker] Fatal startup error:", err);
  process.exit(1);
});
