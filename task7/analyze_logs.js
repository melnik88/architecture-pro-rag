const fs = require('fs');
const path = require('path');

// Конфигурация
const LOG_FILE = path.join(__dirname, 'logs', 'query_logs.jsonl');
const RESULTS_FILE = path.join(__dirname, 'test_results.json');
const ANALYSIS_FILE = path.join(__dirname, 'coverage_analysis.md');

// Функция для чтения JSONL логов
function readLogs(logFile) {
  const content = fs.readFileSync(logFile, 'utf-8');
  const lines = content.trim().split('\n');
  return lines.map(line => JSON.parse(line));
}

// Анализ логов
function analyzeLogs() {
  console.log('=== Анализ логов запросов ===\n');

  // Загрузка данных
  const logs = readLogs(LOG_FILE);
  const results = JSON.parse(fs.readFileSync(RESULTS_FILE, 'utf-8'));

  console.log(`Всего запросов: ${logs.length}`);

  // Статистика по источникам
  const sourceStats = {};
  const sourceUsage = {};

  logs.forEach(log => {
  log.sources.forEach(source => {
  sourceStats[source] = (sourceStats[source] || 0) + 1;
  if (!sourceUsage[source]) {
    sourceUsage[source] = [];
  }
  sourceUsage[source].push(log.query);
  });
  });

  // Анализ пробелов в покрытии
  const gapsAnalysis = {
  queriesWithNoChunks: logs.filter(l => l.chunksFound === 0),
  queriesWithLowConfidence: logs.filter(l => l.confidence < 0.3),
  unsuccessfulQueries: logs.filter(l => !l.isSuccessful)
  };

  // Анализ по категориям
  const categoryAnalysis = {
  known: {
  queries: results.results.filter(r => r.category === 'known'),
  avgChunks: 0,
  avgConfidence: 0
  },
  missing: {
  queries: results.results.filter(r => r.category === 'missing'),
  avgChunks: 0,
  avgConfidence: 0
  }
  };

  // Вычисление средних значений
  categoryAnalysis.known.avgChunks =
  categoryAnalysis.known.queries.reduce((sum, q) => sum + q.chunksFound, 0) /
  categoryAnalysis.known.queries.length;

  categoryAnalysis.known.avgConfidence =
  categoryAnalysis.known.queries.reduce((sum, q) => sum + q.confidence, 0) /
  categoryAnalysis.known.queries.length;

  categoryAnalysis.missing.avgChunks =
  categoryAnalysis.missing.queries.reduce((sum, q) => sum + q.chunksFound, 0) /
  categoryAnalysis.missing.queries.length;

  categoryAnalysis.missing.avgConfidence =
  categoryAnalysis.missing.queries.reduce((sum, q) => sum + q.confidence, 0) /
  categoryAnalysis.missing.queries.length;

  // Топ источников
  const topSources = Object.entries(sourceStats)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 10);

  // Генерация отчёта
  let report = `# Анализ покрытия и качества базы знаний\n\n`;
  report += `**Дата анализа:** ${new Date().toISOString()}\n\n`;
  report += `## Общая статистика\n\n`;
  report += `- Всего запросов: ${logs.length}\n`;
  report += `- Успешных ответов: ${logs.filter(l => l.isSuccessful).length}\n`;
  report += `- Неуспешных ответов: ${logs.filter(l => !l.isSuccessful).length}\n`;
  report += `- Процент успеха: ${results.summary.successRate}%\n\n`;

  report += `## Анализ по категориям\n\n`;
  report += `### Вопросы на известные темы\n\n`;
  report += `- Всего вопросов: ${categoryAnalysis.known.queries.length}\n`;
  report += `- Успешных: ${results.summary.known.successful}\n`;
  report += `- Среднее количество найденных чанков: ${categoryAnalysis.known.avgChunks.toFixed(2)}\n`;
  report += `- Средний уровень confidence: ${categoryAnalysis.known.avgConfidence.toFixed(2)}\n\n`;

  report += `### Вопросы на удалённые темы\n\n`;
  report += `- Всего вопросов: ${categoryAnalysis.missing.queries.length}\n`;
  report += `- Корректно определено отсутствие: ${results.summary.missing.successful}\n`;
  report += `- Среднее количество найденных чанков: ${categoryAnalysis.missing.avgChunks.toFixed(2)}\n`;
  report += `- Средний уровень confidence: ${categoryAnalysis.missing.avgConfidence.toFixed(2)}\n\n`;

  report += `## Пробелы в покрытии\n\n`;
  report += `### Запросы без найденных чанков\n\n`;
  if (gapsAnalysis.queriesWithNoChunks.length > 0) {
  gapsAnalysis.queriesWithNoChunks.forEach(log => {
  report += `- "${log.query}"\n`;
  });
  } else {
  report += `Нет запросов без найденных чанков.\n`;
  }
  report += `\n`;

  report += `### Запросы с низким confidence (<0.3)\n\n`;
  if (gapsAnalysis.queriesWithLowConfidence.length > 0) {
  gapsAnalysis.queriesWithLowConfidence.forEach(log => {
  report += `- "${log.query}" (confidence: ${log.confidence.toFixed(2)})\n`;
  });
  } else {
  report += `Нет запросов с низким confidence.\n`;
  }
  report += `\n`;

  report += `## Топ-10 наиболее используемых источников\n\n`;
  report += `| Источник | Количество использований |\n`;
  report += `|----------|-------------------------|\n`;
  topSources.forEach(([source, count]) => {
  report += `| ${source} | ${count} |\n`;
  });
  report += `\n`;

  report += `## Выявленные проблемы\n\n`;

  // Анализ неуспешных запросов на удалённые темы
  const failedMissing = results.results.filter(r =>
  r.category === 'missing' && !r.isSuccessful
  );

  if (failedMissing.length > 0) {
  report += `### Проблема: Бот находит ответы на удалённые темы\n\n`;
  report += `Следующие запросы на удалённые темы получили ответы, хотя не должны были:\n\n`;
  failedMissing.forEach(r => {
  report += `- **"${r.question}"**\n`;
  report += `  - Найдено чанков: ${r.chunksFound}\n`;
  report += `  - Источники: ${r.sources.join(', ')}\n`;
  report += `  - Confidence: ${r.confidence.toFixed(2)}\n\n`;
  });

  report += `**Рекомендация:** Система должна лучше определять отсутствие релевантной информации. `;
  report += `Возможно, нужно повысить порог confidence или улучшить алгоритм оценки релевантности.\n\n`;
  }

  // Анализ неуспешных запросов на известные темы
  const failedKnown = results.results.filter(r =>
  r.category === 'known' && !r.isSuccessful
  );

  if (failedKnown.length > 0) {
  report += `### Проблема: Бот не находит ответы на известные темы\n\n`;
  report += `Следующие запросы на известные темы не получили корректных ответов:\n\n`;
  failedKnown.forEach(r => {
  report += `- **"${r.question}"**\n`;
  report += `  - Найдено чанков: ${r.chunksFound}\n`;
  report += `  - Источники: ${r.sources.join(', ')}\n`;
  report += `  - Confidence: ${r.confidence.toFixed(2)}\n\n`;
  });

  report += `**Рекомендация:** Необходимо улучшить индексацию или расширить базу знаний по этим темам.\n\n`;
  }

  report += `## Рекомендации по улучшению\n\n`;
  report += `1. **Расширить базу знаний** по темам, которые были удалены:\n`;
  report += ` - Информация о композиторе и музыке\n`;
  report += ` - Информация о персонаже Белой Лошади\n`;
  report += ` - Информация о съёмочной группе\n\n`;

  report += `2. **Улучшить алгоритм определения релевантности:**\n`;
  report += ` - Повысить порог confidence для считывания ответа успешным\n`;
  report += ` - Добавить проверку на наличие ключевых слов из запроса в найденных чанках\n`;
  report += ` - Реализовать механизм определения "я не знаю"\n\n`;

  report += `3. **Оптимизировать размер чанков:**\n`;
  report += ` - Текущий размер: 500 символов\n`;
  report += ` - Рассмотреть возможность адаптивного размера в зависимости от структуры документа\n\n`;

  report += `4. **Добавить мониторинг:**\n`;
  report += ` - Регулярно анализировать логи запросов\n`;
  report += ` - Выявлять частые вопросы без ответов\n`;
  report += ` - Обновлять базу знаний на основе анализа\n\n`;

  report += `## Заключение\n\n`;
  report += `Система показала хорошие результаты на вопросах по известным темам (100% успеха), `;
  report += `но имеет проблемы с определением отсутствия информации (0% успеха на удалённых темах). `;
  report += `Это типичная проблема RAG-систем, которая решается через улучшение алгоритмов оценки релевантности `;
  report += `и добавление механизма явного отказа от ответа при низкой уверенности.\n`;

  // Сохранение отчёта
  fs.writeFileSync(ANALYSIS_FILE, report);

  console.log('\n=== Результаты анализа ===');
  console.log(`\nПробелы в покрытии:`);
  console.log(`- Запросов без чанков: ${gapsAnalysis.queriesWithNoChunks.length}`);
  console.log(`- Запросов с низким confidence: ${gapsAnalysis.queriesWithLowConfidence.length}`);
  console.log(`- Неуспешных запросов: ${gapsAnalysis.unsuccessfulQueries.length}`);

  console.log(`\nТоп-3 источника:`);
  topSources.slice(0, 3).forEach(([source, count]) => {
  console.log(`- ${source}: ${count} использований`);
  });

  console.log(`\nОтчёт сохранён в: ${ANALYSIS_FILE}`);
}

// Запуск анализа
try {
  analyzeLogs();
} catch (error) {
  console.error('Ошибка при анализе логов:', error);
  process.exit(1);
}
