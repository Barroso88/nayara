export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  process.env.TZ ||= "Europe/Lisbon";
  const run = async () => {
    try {
      const [{ getDb }, { dailyMaintenance }] = await Promise.all([import("./db"), import("./lib/backup")]);
      await dailyMaintenance(await getDb());
    } catch (e) {
      console.error("Manutenção diária falhou:", e instanceof Error ? e.message : e);
    }
  };
  setTimeout(run, 30_000).unref();
  setInterval(run, 6 * 3600_000).unref();

  let sending = false;
  setInterval(async () => {
    if (sending) return;
    sending = true;
    try {
      const [{ getDb }, { sendDue }, { today }] = await Promise.all([import("./db"), import("./lib/push"), import("./lib/format")]);
      await sendDue(await getDb(), { today: today(), time: new Date().toTimeString().slice(0, 5) });
    } catch (e) {
      console.error("Notificações falharam:", e instanceof Error ? e.message : e);
    } finally {
      sending = false;
    }
  }, 60_000).unref();
}
