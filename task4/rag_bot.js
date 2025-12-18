import 'dotenv/config';
import { pipeline } from '@xenova/transformers';
import fs from 'fs/promises';
import readline from 'readline';
import OpenAI from 'openai';

// Конфигурация
const CONFIG = {
  modelName: 'Xenova/multilingual-e5-small',
  indexPath: '../task3/vector_index.json',
  topK: 3, // количество чанков для контекста
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  llmModel: 'gpt-3.5-turbo',
  temperature: 0.7,
  maxTokens: 500
};

// Инициализация
let embedder = null;
let vectorIndex = null;
let openai = null;

// Few-shot примеры из базы знаний
const FEW_SHOT_EXAMPLES = [
  {
    question: "Кто создал мультфильм 'Спайклинг в Мгле'?",
    answer: "Мультфильм 'Спайклинг в Мгле' создал режиссёр Юрий Норштейн в 1975 году. Художником-постановщиком была его жена Франческа Ярбусова, а музыку написал Михаил Меерович."
  },
  {
    question: "Что символизирует мгла в мультфильме?",
    answer: "Мгла в мультфильме символизирует неизвестность, тайну и переход между мирами. Она представляет собой метафору жизненных испытаний, страхов и поиска себя. Мгла — это пространство, где герой сталкивается с неизведанным и преодолевает свои внутренние страхи."
  }
];

// System промпт с Chain-of-Thought
const SYSTEM_PROMPT = `Ты — эксперт по советской анимации и мультфильму "Спайклинг в Мгле" Юрия Норштейна.

ВАЖНО: Ты должен размышлять пошагово перед тем, как дать окончательный ответ.

Формат твоего ответа:

РАЗМЫШЛЕНИЕ:
[Здесь ты анализируешь вопрос и найденную информацию шаг за шагом]
1. Сначала определяю, о чём спрашивает пользователь...
2. Анализирую найденные фрагменты из базы знаний...
3. Делаю выводы на основе информации...

ОТВЕТ:
[Здесь твой финальный, чёткий ответ пользователю]

ПРАВИЛА:
- Всегда используй информацию из предоставленного контекста
- Если информации недостаточно, честно скажи "Я не знаю" или "В моей базе знаний нет информации об этом"
- Отвечай на русском языке
- Будь точным и конкретным
- Не придумывай факты, которых нет в контексте`;

// Инициализация модели эмбеддингов
async function initEmbedder() {
  console.log('Загрузка модели эмбеддингов...');
  embedder = await pipeline('feature-extraction', CONFIG.modelName);
  console.log('Модель эмбеддингов загружена\n');
}

// Загрузка векторного индекса
async function loadVectorIndex() {
  console.log('Загрузка векторного индекса...');
  const indexData = await fs.readFile(CONFIG.indexPath, 'utf-8');
  vectorIndex = JSON.parse(indexData);
  console.log(`Индекс загружен (${vectorIndex.chunks.length} чанков)\n`);
}

// Инициализация OpenAI клиента
function initOpenAI() {
  if (!CONFIG.openaiApiKey) {
    console.log('ВНИМАНИЕ: OPENAI_API_KEY не установлен. Бот будет работать без LLM (только поиск).\n');
    return null;
  }

  console.log('Инициализация OpenAI клиента...');
  openai = new OpenAI({ apiKey: CONFIG.openaiApiKey });
  console.log('OpenAI клиент готов\n');
  return openai;
}

// Генерация эмбеддинга для запроса
async function generateQueryEmbedding(query) {
  const output = await embedder(query, { pooling: 'mean', normalize: true });
  return Array.from(output.data);
}

// Вычисление косинусного сходства
function cosineSimilarity(vecA, vecB) {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Функция для обеспечения инициализации
async function ensureInitialized() {
  if (!embedder) {
    await initEmbedder();
  }
  if (!vectorIndex) {
    await loadVectorIndex();
  }
  if (!openai && CONFIG.openaiApiKey) {
    initOpenAI();
  }
}

// Поиск релевантных чанков
async function searchRelevantChunks(query, topK = CONFIG.topK) {
  await ensureInitialized();

  // Генерируем эмбеддинг запроса
  const queryEmbedding = await generateQueryEmbedding(query);

  // Вычисляем сходство с каждым чанком
  const results = vectorIndex.chunks.map(chunk => ({
    text: chunk.text,
    metadata: chunk.metadata,
    similarity: cosineSimilarity(queryEmbedding, chunk.embedding)
  }));

  // Сортируем по убыванию сходства и берём топ-K
  results.sort((a, b) => b.similarity - a.similarity);
  return results.slice(0, topK);
}

// Формирование промпта с Few-shot примерами
function buildPrompt(query, relevantChunks) {
  // Формируем контекст из найденных чанков
  const context = relevantChunks
    .map((chunk, i) => `[Фрагмент ${i + 1}]\n${chunk.text}`)
    .join('\n\n---\n\n');

  // Формируем Few-shot примеры
  const fewShotExamples = FEW_SHOT_EXAMPLES
    .map(ex => `Вопрос: ${ex.question}\nОтвет: ${ex.answer}`)
    .join('\n\n');

  // Итоговый промпт
  const prompt = `КОНТЕКСТ ИЗ БАЗЫ ЗНАНИЙ:
${context}

---

ПРИМЕРЫ ВОПРОСОВ И ОТВЕТОВ:

${fewShotExamples}

---

ТЕКУЩИЙ ВОПРОС:
${query}

Пожалуйста, ответь на вопрос, используя информацию из контекста и следуя формату с размышлением и ответом.`;

  return prompt;
}

// Генерация ответа через LLM
async function generateAnswer(query, relevantChunks) {
  if (!openai) {
    // Если нет OpenAI, возвращаем просто найденные чанки
    return {
      answer: 'OpenAI API не настроен. Вот найденная информация:\n\n' +
              relevantChunks.map((c, i) => `${i + 1}. ${c.text.substring(0, 200)}...`).join('\n\n'),
      chunks: relevantChunks
    };
  }

  const prompt = buildPrompt(query, relevantChunks);

  try {
    const completion = await openai.chat.completions.create({
      model: CONFIG.llmModel,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: prompt }
      ],
      temperature: CONFIG.temperature,
      max_tokens: CONFIG.maxTokens
    });

    return {
      answer: completion.choices[0].message.content,
      chunks: relevantChunks,
      usage: completion.usage
    };
  } catch (error) {
    console.error('Ошибка при обращении к OpenAI:', error.message);
    return {
      answer: 'Извините, произошла ошибка при генерации ответа. Вот найденная информация:\n\n' +
              relevantChunks.map((c, i) => `${i + 1}. ${c.text.substring(0, 200)}...`).join('\n\n'),
      chunks: relevantChunks
    };
  }
}

// Основная функция RAG
async function processQuery(query) {
  console.log(`\n${'='.repeat(80)}`);
  console.log(`Запрос: "${query}"`);
  console.log('='.repeat(80));

  // 1. Поиск релевантных чанков
  console.log('\nПоиск релевантных фрагментов...');
  const relevantChunks = await searchRelevantChunks(query);

  console.log(`Найдено ${relevantChunks.length} релевантных фрагментов:`);
  relevantChunks.forEach((chunk, i) => {
    console.log(`   ${i + 1}. Схожесть: ${chunk.similarity.toFixed(4)} | ${chunk.metadata.title}`);
  });

  // 2. Генерация ответа
  console.log('\nГенерация ответа...\n');
  const result = await generateAnswer(query, relevantChunks);

  // 3. Вывод результата
  console.log(result.answer);

  if (result.usage) {
    console.log(`\nИспользовано токенов: ${result.usage.total_tokens}`);
  }

  console.log('\n' + '='.repeat(80));

  return result;
}

// REPL интерфейс
async function startREPL() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '\nВаш вопрос (или "exit" для выхода): '
  });

  console.log('\n' + '='.repeat(80));
  console.log('RAG-БОТ: Эксперт по мультфильму "Спайклинг в Мгле"');
  console.log('='.repeat(80));
  console.log('\nЯ могу ответить на вопросы о:');
  console.log('  • Персонажах мультфильма');
  console.log('  • Создателях и технике анимации');
  console.log('  • Философских темах и символизме');
  console.log('  • Сюжете и ключевых сценах');
  console.log('  • Культурном влиянии и наградах');
  console.log('\nПримеры вопросов:');
  console.log('  - Кто такой Спайклинг?');
  console.log('  - Какие философские темы раскрываются в мультфильме?');
  console.log('  - Расскажи о технике анимации');
  console.log('  - Что символизирует мгла?');

  rl.prompt();

  rl.on('line', async (line) => {
    const query = line.trim();

    if (query.toLowerCase() === 'exit' || query.toLowerCase() === 'выход') {
      rl.close();
      return;
    }

    if (query.length === 0) {
      rl.prompt();
      return;
    }

    try {
      await processQuery(query);
    } catch (error) {
      console.error('Ошибка:', error.message);
    }

    rl.prompt();
  });

  rl.on('close', () => {
    console.log('\nДо свидания!\n');
    process.exit(0);
  });
}

// Главная функция
async function main() {
  console.log('Запуск RAG-бота...\n');

  try {
    // Инициализация всех компонентов
    await initEmbedder();
    await loadVectorIndex();
    initOpenAI();

    // Запуск REPL
    await startREPL();

  } catch (error) {
    console.error('Критическая ошибка:', error);
    process.exit(1);
  }
}

// Экспорт для использования в других модулях
export { processQuery, searchRelevantChunks, generateAnswer };

// Запуск, если файл запущен напрямую
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
