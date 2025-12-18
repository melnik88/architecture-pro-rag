import { pipeline } from '@xenova/transformers';
import fs from 'fs/promises';

// Конфигурация
const CONFIG = {
  modelName: 'Xenova/multilingual-e5-small',
  indexPath: './vector_index.json',
  topK: 5 // количество результатов для возврата
};

// Инициализация модели эмбеддингов
let embedder = null;

async function initEmbedder() {
  console.log(' Загрузка модели эмбеддингов...');
  embedder = await pipeline('feature-extraction', CONFIG.modelName);
  console.log(' Модель загружена\n');
  return embedder;
}

// Функция для генерации эмбеддинга запроса
async function generateQueryEmbedding(query) {
  const output = await embedder(query, { pooling: 'mean', normalize: true });
  return Array.from(output.data);
}

// Функция для вычисления косинусного сходства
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

// Функция для поиска по индексу
async function searchIndex(query, topK = CONFIG.topK) {
  console.log(`Поиск по запросу: "${query}"\n`);

  // Загружаем индекс
  const indexData = await fs.readFile(CONFIG.indexPath, 'utf-8');
  const index = JSON.parse(indexData);

  // Генерируем эмбеддинг запроса
  const queryEmbedding = await generateQueryEmbedding(query);

  // Вычисляем сходство с каждым чанком
  const results = index.chunks.map(chunk => ({
    text: chunk.text,
    metadata: chunk.metadata,
    similarity: cosineSimilarity(queryEmbedding, chunk.embedding)
  }));

  // Сортируем по убыванию сходства и берём топ-K
  results.sort((a, b) => b.similarity - a.similarity);
  const topResults = results.slice(0, topK);

  return {
    documents: [topResults.map(r => r.text)],
    metadatas: [topResults.map(r => r.metadata)],
    distances: [topResults.map(r => 1 - r.similarity)] // конвертируем в расстояние
  };
}

// Функция для форматирования результатов
function formatResults(results) {
  console.log(' Найденные результаты:\n');
  console.log('='.repeat(80) + '\n');

  const documents = results.documents[0];
  const metadatas = results.metadatas[0];
  const distances = results.distances[0];

  for (let i = 0; i < documents.length; i++) {
    const similarity = (1 - distances[i]).toFixed(4);

    console.log(`Результат #${i + 1} (схожесть: ${similarity})`);
    console.log(`Файл: ${metadatas[i].filename}`);
    console.log(`Заголовок: ${metadatas[i].title}`);
    console.log(`Чанк ID: ${metadatas[i].chunkIndex}`);
    console.log('\nТекст:');
    console.log(documents[i].substring(0, 300) + '...');
    console.log('\n' + '-'.repeat(80) + '\n');
  }
}

// Примеры запросов
const EXAMPLE_QUERIES = [
  'Кто создал мультфильм Ёжик в тумане?',
  'Какие философские темы раскрываются в мультфильме?',
  'Расскажи о персонаже Медвежонок',
  'Какая техника анимации использовалась?',
  'Что символизирует туман в мультфильме?'
];

// Главная функция
async function main() {
  console.log(' Пример поиска по векторному индексу\n');
  console.log('='.repeat(80) + '\n');

  try {
    // Инициализация модели
    await initEmbedder();

    // Проверяем, что индекс существует
    try {
      await fs.access(CONFIG.indexPath);
    } catch (e) {
      console.error(' Индекс не найден! Сначала запустите: npm run build');
      process.exit(1);
    }

    // Если передан аргумент командной строки, используем его как запрос
    if (process.argv.length > 2) {
      const query = process.argv.slice(2).join(' ');
      const results = await searchIndex(query);
      formatResults(results);
    } else {
      // Иначе выполняем примеры запросов
      console.log('Выполнение примеров запросов...\n');

      for (const query of EXAMPLE_QUERIES) {
        const results = await searchIndex(query);
        formatResults(results);

        // Небольшая пауза между запросами для читаемости
        await new Promise(resolve => setTimeout(resolve, 1000));
      }

      console.log('='.repeat(80));
      console.log('\n Подсказка: Вы можете выполнить свой запрос:');
      console.log('   node query_example.js "ваш запрос здесь"\n');
    }

  } catch (error) {
    console.error(' Ошибка при поиске:', error);
    process.exit(1);
  }
}

// Запуск
main();
