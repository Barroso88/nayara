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
}
