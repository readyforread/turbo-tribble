import "dotenv/config";
import { seedDatabase } from "./seed-data";
import { pool } from "./index";

async function main() {
  console.log("🚀 Запуск наполнения базы прошивок FlashVault...");
  const result = await seedDatabase();
  console.log(
    `✅ Готово! Марок: ${result.brandsCount}, стоков: ${result.stocksCount}, тюн-файлов: ${result.tunesCount}`
  );
  await pool.end();
}

main().catch((err) => {
  console.error("❌ Ошибка при сидинге БД:", err);
  process.exit(1);
});
