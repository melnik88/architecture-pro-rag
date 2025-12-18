import { pipeline } from '@xenova/transformers';
import fs from 'fs/promises';
import path from 'path';

// Конфигурация
const CONFIG = {
  modelName: 'Xenova/multilingual-e5-small',
  knowledgeBasePath: '../task2/knowledge_base',
  indexPath: './vector_index.json',
  chunkSize: 500, // размер чанка в токенах (примерно 300-400 слов)
  chunkOverlap: 50 // перекрытие между чанками
};

// Инициализация модели эмбеддингов
let embedder = null;

async function initEmbedder() {
  console.log(' Загрузка модели эмбеддингов...');
  console.log(`   Модель: ${CONFIG.modelName}`);

  embedder = await pipeline('feature-extraction', CONFIG.modelName);

  console.log(' Модель загружена успешно\n');
  return embedder;
}

// Функция для разбиения текста на чанки
function splitIntoChunks(text, chunkSize, overlap) {
  const words = text.split(/\s+/);
  const chunks = [];

  for (let i = 0; i < words.length; i += chunkSize - overlap) {
    const chunk = words.slice(i, i + chunkSize).join(' ');
    if (chunk.trim().length > 0) {
      chunks.push({
        text: chunk,
        startIndex: i,
        endIndex: Math.min(i + chunkSize, words.length)
      });
    }
  }

  return chunks;
}

// Функция для чтения всех файлов из базы знаний
async function readKnowledgeBase(basePath) {
  console.log(' Чтение базы знаний...');
  const files = await fs.readdir(basePath);
  const mdFiles = files.filter(f => f.endsWith('.md'));

  const documents = [];

  for (const file of mdFiles) {
    const filePath = path.join(basePath, file);
    const content = await fs.readFile(filePath, 'utf-8');

    // Извлекаем заголовок из первой строки
    const lines = content.split('\n');
    const title = lines[0].replace(/^#\s*/, '').trim();

    documents.push({
      filename: file,
      title: title,
      content: content,
      path: filePath
    });
  }

  console.log(` Прочитано ${documents.length} документов\n`);
  return documents;
}

// Функция для создания чанков из документов
function createChunks(documents) {
  console.log('Разбиение документов на чанки...');
  const allChunks = [];
  let chunkId = 0;

  for (const doc of documents) {
    const chunks = splitIntoChunks(doc.content, CONFIG.chunkSize, CONFIG.chunkOverlap);

    for (const chunk of chunks) {
      allChunks.push({
        id: `chunk_${chunkId}`,
        text: chunk.text,
        metadata: {
          filename: doc.filename,
          title: doc.title,
          path: doc.path,
          startIndex: chunk.startIndex,
          endIndex: chunk.endIndex,
          chunkIndex: chunkId
        }
      });
      chunkId++;
    }
  }

  console.log(` Создано ${allChunks.length} чанков\n`);
  return allChunks;
}

// Функция для генерации эмбеддингов
async function generateEmbeddings(chunks) {
  console.log('Генерация эмбеддингов...');
  const startTime = Date.now();

  const embeddings = [];
  const batchSize = 10; // обрабатываем по 10 чанков за раз

  for (let i = 0; i < chunks.length; i += batchSize) {
    const batch = chunks.slice(i, i + batchSize);
    const texts = batch.map(c => c.text);

    // Генерируем эмбеддинги для батча
    const batchEmbeddings = await Promise.all(
      texts.map(async (text) => {
        const output = await embedder(text, { pooling: 'mean', normalize: true });
        return Array.from(output.data);
      })
    );

    embeddings.push(...batchEmbeddings);

    const progress = Math.round(((i + batch.length) / chunks.length) * 100);
    process.stdout.write(`\r   Прогресс: ${progress}% (${i + batch.length}/${chunks.length})`);
  }

  const endTime = Date.now();
  const duration = ((endTime - startTime) / 1000).toFixed(2);

  console.log(`\n Эмбеддинги сгенерированы за ${duration} секунд\n`);

  return { embeddings, duration };
}

// Функция для создания индекса (JSON-файл)
async function createIndex(chunks, embeddings) {
  console.log('Создание векторного индекса...');

  const index = {
    metadata: {
      model: CONFIG.modelName,
      description: 'База знаний о мультфильме "Ёжик в тумане"',
      createdAt: new Date().toISOString(),
      totalChunks: chunks.length,
      embeddingDimension: embeddings[0].length
    },
    chunks: chunks.map((chunk, i) => ({
      id: chunk.id,
      text: chunk.text,
      embedding: embeddings[i],
      metadata: chunk.metadata
    }))
  };

  await fs.writeFile(
    CONFIG.indexPath,
    JSON.stringify(index, null, 2),
    'utf-8'
  );

  console.log(` Индекс сохранён в ${CONFIG.indexPath}\n`);
  console.log(`   Размер файла: ${(JSON.stringify(index).length / 1024 / 1024).toFixed(2)} MB\n`);

  return index;
}

// Функция для сохранения статистики
async function saveStats(chunks, duration, embeddingDim) {
  const stats = {
    timestamp: new Date().toISOString(),
    model: CONFIG.modelName,
    knowledgeBase: CONFIG.knowledgeBasePath,
    totalChunks: chunks.length,
    chunkSize: CONFIG.chunkSize,
    chunkOverlap: CONFIG.chunkOverlap,
    embeddingDimension: embeddingDim,
    indexingDuration: `${duration} секунд`,
    indexPath: CONFIG.indexPath,
    files: [...new Set(chunks.map(c => c.metadata.filename))].sort()
  };

  await fs.writeFile(
    'indexing_stats.json',
    JSON.stringify(stats, null, 2),
    'utf-8'
  );

  console.log(' Статистика сохранена в indexing_stats.json\n');
  return stats;
}

// Главная функция
async function main() {
  console.log(' Начало построения векторного индекса\n');
  console.log('='.repeat(50) + '\n');

  try {
    // 1. Инициализация модели
    await initEmbedder();

    // 2. Чтение базы знаний
    const documents = await readKnowledgeBase(CONFIG.knowledgeBasePath);

    // 3. Создание чанков
    const chunks = createChunks(documents);

    // 4. Генерация эмбеддингов
    const { embeddings, duration } = await generateEmbeddings(chunks);

    // 5. Создание индекса
    await createIndex(chunks, embeddings);

    // 6. Сохранение статистики
    const embeddingDim = embeddings[0].length;
    const stats = await saveStats(chunks, duration, embeddingDim);

    // Вывод итоговой статистики
    console.log('='.repeat(50));
    console.log('ИНДЕКС УСПЕШНО СОЗДАН!\n');
    console.log(' Статистика:');
    console.log(`   • Модель: ${stats.model}`);
    console.log(`   • Размерность эмбеддингов: ${stats.embeddingDimension}`);
    console.log(`   • Всего чанков: ${stats.totalChunks}`);
    console.log(`   • Размер чанка: ${stats.chunkSize} токенов`);
    console.log(`   • Перекрытие: ${stats.chunkOverlap} токенов`);
    console.log(`   • Время индексации: ${stats.indexingDuration}`);
    console.log(`   • Файлов обработано: ${stats.files.length}`);
    console.log('='.repeat(50) + '\n');

  } catch (error) {
    console.error(' Ошибка при построении индекса:', error);
    process.exit(1);
  }
}

// Запуск
main();
