const fs = require('fs');
const path = require('path');
const natural = require('natural');

// Конфигурация
const INDEX_FILE = path.join(__dirname, 'vector_index_modified.json');
const QUESTIONS_FILE = path.join(__dirname, 'golden_questions.json');
const LOG_FILE = path.join(__dirname, 'logs', 'query_logs.jsonl');
const RESULTS_FILE = path.join(__dirname, 'test_results.json');
const TOP_K = 3; // количество релевантных чанков

// Инициализация TF-IDF
const TfIdf = natural.TfIdf;
const tokenizer = new natural.WordTokenizer();

// Класс для логирования запросов
class QueryLogger {
  constructor(logFile) {
  this.logFile = logFile;
  // Создаём директорию для логов если её нет
  const logDir = path.dirname(logFile);
  if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir, { recursive: true });
  }
  }

  log(entry) {
  const logEntry = {
  timestamp: new Date().toISOString(),
  ...entry
  };
  fs.appendFileSync(this.logFile, JSON.stringify(logEntry) + '\n');
  }
}

// Класс RAG-бота с логированием
class RAGBotWithLogging {
  constructor(indexFile, logger) {
  this.logger = logger;
  this.loadIndex(indexFile);
  }

  loadIndex(indexFile) {
  console.log(`Загрузка индекса из ${indexFile}...`);
  const data = fs.readFileSync(indexFile, 'utf-8');
  const index = JSON.parse(data);

  this.chunks = index.chunks;
  this.metadata = index.metadata;

  // Создаём TF-IDF индекс
  this.tfidf = new TfIdf();
  this.chunks.forEach(chunk => {
  this.tfidf.addDocument(chunk.text);
  });

  console.log(`Загружено чанков: ${this.chunks.length}`);
  }

  // Поиск релевантных чанков
  searchChunks(query, topK = TOP_K) {
  const results = [];

  this.tfidf.tfidfs(query, (i, measure) => {
  if (measure > 0) {
    results.push({
    chunkId: this.chunks[i].id,
    score: measure,
    text: this.chunks[i].text,
    source: this.chunks[i].source,
    length: this.chunks[i].length
    });
  }
  });

  // Сортируем по релевантности и берём топ-K
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, topK);
  }

  // Генерация ответа на основе найденных чанков
  generateAnswer(query, chunks) {
  if (chunks.length === 0) {
  return {
    answer: "К сожалению, я не нашёл информации по вашему запросу в базе знаний.",
    confidence: 0,
    hasAnswer: false
  };
  }

  // Объединяем контекст из найденных чанков
  const context = chunks.map(c => c.text).join('\n\n');

  // Простая эвристика для оценки качества ответа
  const queryTokens = tokenizer.tokenize(query.toLowerCase());
  const contextLower = context.toLowerCase();
  const matchedTokens = queryTokens.filter(token => contextLower.includes(token));
  const confidence = matchedTokens.length / queryTokens.length;

  // Формируем ответ
  const answer = `На основе найденной информации:\n\n${context}`;

  return {
  answer: answer,
  confidence: confidence,
  hasAnswer: true,
  matchedTokens: matchedTokens.length,
  totalTokens: queryTokens.length
  };
  }

  // Основной метод обработки запроса с логированием
  query(question, expectedResult = null) {
  const startTime = Date.now();

  // Поиск релевантных чанков
  const foundChunks = this.searchChunks(question);

  // Генерация ответа
  const result = this.generateAnswer(question, foundChunks);

  const processingTime = Date.now() - startTime;

  // Оценка успешности ответа
  const isSuccessful = this.evaluateAnswer(result, foundChunks, expectedResult);

  // Логирование
  const logEntry = {
  query: question,
  chunksFound: foundChunks.length,
  chunkIds: foundChunks.map(c => c.chunkId),
  sources: [...new Set(foundChunks.map(c => c.source))],
  answerLength: result.answer.length,
  confidence: result.confidence,
  hasAnswer: result.hasAnswer,
  isSuccessful: isSuccessful,
  processingTimeMs: processingTime,
  topScores: foundChunks.map(c => c.score)
  };

  this.logger.log(logEntry);

  return {
  ...result,
  foundChunks: foundChunks,
  logEntry: logEntry
  };
  }

  // Оценка качества ответа
  evaluateAnswer(result, chunks, expectedResult) {
  // Если ожидается, что ответа не должно быть
  if (expectedResult && expectedResult.should_find_answer === false) {
  // Успех если чанков мало или confidence низкий
  return chunks.length === 0 || result.confidence < 0.3;
  }

  // Если ожидается ответ
  if (expectedResult && expectedResult.should_find_answer === true) {
  // Успех если найдены чанки и confidence достаточный
  return chunks.length > 0 && result.confidence > 0.2;
  }

  // По умолчанию - успех если есть чанки
  return chunks.length > 0;
  }
}

// Функция для запуска тестов
async function runTests() {
  console.log('=== Тестирование покрытия RAG-бота ===\n');

  // Инициализация
  const logger = new QueryLogger(LOG_FILE);
  const bot = new RAGBotWithLogging(INDEX_FILE, logger);

  // Загрузка вопросов
  const questions = JSON.parse(fs.readFileSync(QUESTIONS_FILE, 'utf-8'));
  console.log(`Загружено вопросов: ${questions.length}\n`);

  // Результаты тестирования
  const results = {
  timestamp: new Date().toISOString(),
  totalQuestions: questions.length,
  results: [],
  summary: {
  known: { total: 0, successful: 0, failed: 0 },
  missing: { total: 0, successful: 0, failed: 0 }
  }
  };

  // Обработка каждого вопроса
  for (let i = 0; i < questions.length; i++) {
  const q = questions[i];
  console.log(`\n[${i + 1}/${questions.length}] Вопрос (${q.category}): ${q.question}`);

  const response = bot.query(q.question, q);

  const testResult = {
  questionId: q.id,
  question: q.question,
  category: q.category,
  expectedAnswer: q.expected_answer,
  shouldFindAnswer: q.should_find_answer,
  chunksFound: response.foundChunks.length,
  sources: response.logEntry.sources,
  confidence: response.confidence,
  isSuccessful: response.logEntry.isSuccessful,
  answer: response.answer.substring(0, 200) + '...' // Сокращённый ответ
  };

  results.results.push(testResult);

  // Обновление статистики
  if (q.category === 'known') {
  results.summary.known.total++;
  if (testResult.isSuccessful) {
    results.summary.known.successful++;
  } else {
    results.summary.known.failed++;
  }
  } else if (q.category === 'missing') {
  results.summary.missing.total++;
  if (testResult.isSuccessful) {
    results.summary.missing.successful++;
  } else {
    results.summary.missing.failed++;
  }
  }

  console.log(`  Найдено чанков: ${response.foundChunks.length}`);
  console.log(`  Источники: ${response.logEntry.sources.join(', ')}`);
  console.log(`  Confidence: ${response.confidence.toFixed(2)}`);
  console.log(`  Результат: ${testResult.isSuccessful ? '✓ УСПЕХ' : '✗ НЕУДАЧА'}`);
  }

  // Вычисление общей статистики
  results.summary.totalSuccessful = results.summary.known.successful + results.summary.missing.successful;
  results.summary.totalFailed = results.summary.known.failed + results.summary.missing.failed;
  results.summary.successRate = (results.summary.totalSuccessful / results.totalQuestions * 100).toFixed(2);

  // Сохранение результатов
  fs.writeFileSync(RESULTS_FILE, JSON.stringify(results, null, 2));

  // Вывод итоговой статистики
  console.log('\n\n=== ИТОГОВАЯ СТАТИСТИКА ===');
  console.log(`\nВопросы на известные темы (должны найти ответ):`);
  console.log(`  Всего: ${results.summary.known.total}`);
  console.log(`  Успешно: ${results.summary.known.successful}`);
  console.log(`  Неудачно: ${results.summary.known.failed}`);

  console.log(`\nВопросы на удалённые темы (не должны найти ответ):`);
  console.log(`  Всего: ${results.summary.missing.total}`);
  console.log(`  Успешно: ${results.summary.missing.successful}`);
  console.log(`  Неудачно: ${results.summary.missing.failed}`);

  console.log(`\nОбщий процент успеха: ${results.summary.successRate}%`);
  console.log(`\nРезультаты сохранены в: ${RESULTS_FILE}`);
  console.log(`Логи запросов сохранены в: ${LOG_FILE}`);
}

// Запуск тестов
runTests().catch(error => {
  console.error('Ошибка при выполнении тестов:', error);
  process.exit(1);
});
