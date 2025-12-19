import { pipeline } from '@xenova/transformers';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

// Конфигурация
const CONFIG = {
  modelName: 'Xenova/multilingual-e5-small',
  knowledgeBasePath: '../task2/knowledge_base',
  indexPath: './vector_index.json',
  metadataPath: './index_metadata.json',
  logPath: './logs',
  chunkSize: 500,
  chunkOverlap: 50
};

// Класс для логирования
class Logger {
  constructor(logDir) {
  this.logDir = logDir;
  this.logFile = null;
  this.startTime = null;
  }

  async init() {
  // Создаём директорию для логов, если её нет
  try {
  await fs.mkdir(this.logDir, { recursive: true });
  } catch (error) {
  // Директория уже существует
  }

  // Создаём файл лога с временной меткой
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  this.logFile = path.join(this.logDir, `update_${timestamp}.log`);
  this.startTime = Date.now();

  await this.log('='.repeat(70));
  await this.log(' ЗАПУСК ОБНОВЛЕНИЯ ВЕКТОРНОГО ИНДЕКСА');
  await this.log('='.repeat(70));
  await this.log(`Время запуска: ${new Date().toISOString()}`);
  await this.log('');
  }

  async log(message, level = 'INFO') {
  const timestamp = new Date().toISOString();
  const logMessage = `[${timestamp}] [${level}] ${message}`;

  console.log(message);

  if (this.logFile) {
  await fs.appendFile(this.logFile, logMessage + '\n', 'utf-8');
  }
  }

  async error(message, error) {
  const errorMessage = error ? `${message}: ${error.message}\n${error.stack}` : message;
  await this.log(errorMessage, 'ERROR');
  }

  async summary(stats) {
  const duration = ((Date.now() - this.startTime) / 1000).toFixed(2);

  await this.log('');
  await this.log('='.repeat(70));
  await this.log(' ИТОГОВАЯ СТАТИСТИКА');
  await this.log('='.repeat(70));
  await this.log(`Время завершения: ${new Date().toISOString()}`);
  await this.log(`Длительность: ${duration} секунд`);
  await this.log(`Новых файлов: ${stats.newFiles}`);
  await this.log(`Изменённых файлов: ${stats.modifiedFiles}`);
  await this.log(`Удалённых файлов: ${stats.deletedFiles}`);
  await this.log(`Новых чанков: ${stats.newChunks}`);
  await this.log(`Удалённых чанков: ${stats.deletedChunks}`);
  await this.log(`Всего чанков в индексе: ${stats.totalChunks}`);
  await this.log(`Размер индекса: ${stats.indexSize}`);
  await this.log(`Ошибок: ${stats.errors}`);
  await this.log('='.repeat(70));
  }
}

// Функция для вычисления хеша файла
async function getFileHash(filePath) {
  const content = await fs.readFile(filePath, 'utf-8');
  return crypto.createHash('md5').update(content).digest('hex');
}

// Функция для загрузки метаданных индекса
async function loadMetadata() {
  try {
  const data = await fs.readFile(CONFIG.metadataPath, 'utf-8');
  return JSON.parse(data);
  } catch (error) {
  // Если файл не существует, возвращаем пустую структуру
  return {
  files: {},
  lastUpdate: null
  };
  }
}

// Функция для сохранения метаданных
async function saveMetadata(metadata) {
  await fs.writeFile(
  CONFIG.metadataPath,
  JSON.stringify(metadata, null, 2),
  'utf-8'
  );
}

// Функция для загрузки существующего индекса
async function loadIndex() {
  try {
  const data = await fs.readFile(CONFIG.indexPath, 'utf-8');
  return JSON.parse(data);
  } catch (error) {
  // Если индекс не существует, возвращаем пустую структуру
  return {
  metadata: {
    model: CONFIG.modelName,
    description: 'База знаний о мультфильме "Ёжик в тумане"',
    createdAt: new Date().toISOString(),
    totalChunks: 0,
    embeddingDimension: 0
  },
  chunks: []
  };
  }
}

// Функция для сканирования изменений в базе знаний
async function scanChanges(logger) {
  await logger.log('Сканирование изменений в базе знаний...');

  const metadata = await loadMetadata();
  const files = await fs.readdir(CONFIG.knowledgeBasePath);
  const mdFiles = files.filter(f => f.endsWith('.md'));

  const changes = {
  new: [],
  modified: [],
  deleted: [],
  unchanged: []
  };

  // Проверяем новые и изменённые файлы
  for (const file of mdFiles) {
  const filePath = path.join(CONFIG.knowledgeBasePath, file);
  const hash = await getFileHash(filePath);

  if (!metadata.files[file]) {
  changes.new.push({ file, filePath, hash });
  await logger.log(`  Новый файл: ${file}`);
  } else if (metadata.files[file].hash !== hash) {
  changes.modified.push({ file, filePath, hash });
  await logger.log(` Изменён файл: ${file}`);
  } else {
  changes.unchanged.push({ file, filePath, hash });
  }
  }

  // Проверяем удалённые файлы
  for (const file in metadata.files) {
  if (!mdFiles.includes(file)) {
  changes.deleted.push(file);
  await logger.log(`  Удалён файл: ${file}`);
  }
  }

  await logger.log(` Сканирование завершено:`);
  await logger.log(` Новых: ${changes.new.length}`);
  await logger.log(` Изменённых: ${changes.modified.length}`);
  await logger.log(` Удалённых: ${changes.deleted.length}`);
  await logger.log(` Без изменений: ${changes.unchanged.length}`);
  await logger.log('');

  return { changes, metadata };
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

// Функция для обработки изменённых файлов
async function processChangedFiles(changes, logger) {
  await logger.log('Обработка изменённых файлов...');

  const filesToProcess = [...changes.new, ...changes.modified];
  const newChunks = [];

  for (const { file, filePath, hash } of filesToProcess) {
  const content = await fs.readFile(filePath, 'utf-8');
  const lines = content.split('\n');
  const title = lines[0].replace(/^#\s*/, '').trim();

  const chunks = splitIntoChunks(content, CONFIG.chunkSize, CONFIG.chunkOverlap);

  for (const chunk of chunks) {
  newChunks.push({
    text: chunk.text,
    metadata: {
    filename: file,
    title: title,
    path: filePath,
    hash: hash,
    startIndex: chunk.startIndex,
    endIndex: chunk.endIndex
    }
  });
  }

  await logger.log(` Обработан: ${file} (${chunks.length} чанков)`);
  }

  await logger.log(` Создано ${newChunks.length} новых чанков`);
  await logger.log('');

  return newChunks;
}

// Функция для генерации эмбеддингов
async function generateEmbeddings(chunks, embedder, logger) {
  await logger.log('Генерация эмбеддингов...');

  const embeddings = [];
  const batchSize = 10;

  for (let i = 0; i < chunks.length; i += batchSize) {
  const batch = chunks.slice(i, i + batchSize);
  const texts = batch.map(c => c.text);

  const batchEmbeddings = await Promise.all(
  texts.map(async (text) => {
    const output = await embedder(text, { pooling: 'mean', normalize: true });
    return Array.from(output.data);
  })
  );

  embeddings.push(...batchEmbeddings);

  const progress = Math.round(((i + batch.length) / chunks.length) * 100);
  await logger.log(`  Прогресс: ${progress}% (${i + batch.length}/${chunks.length})`);
  }

  await logger.log(' Эмбеддинги сгенерированы');
  await logger.log('');

  return embeddings;
}

// Функция для обновления индекса
async function updateIndex(index, changes, newChunks, embeddings, logger) {
  await logger.log('Обновление векторного индекса...');

  // Удаляем чанки из удалённых и изменённых файлов
  const filesToRemove = new Set([
  ...changes.deleted,
  ...changes.modified.map(f => f.file)
  ]);

  const deletedChunks = index.chunks.filter(chunk =>
  filesToRemove.has(chunk.metadata.filename)
  ).length;

  index.chunks = index.chunks.filter(chunk =>
  !filesToRemove.has(chunk.metadata.filename)
  );

  await logger.log(`  Удалено старых чанков: ${deletedChunks}`);

  // Добавляем новые чанки
  let chunkId = index.chunks.length > 0
  ? Math.max(...index.chunks.map(c => parseInt(c.id.split('_')[1]))) + 1
  : 0;

  for (let i = 0; i < newChunks.length; i++) {
  index.chunks.push({
  id: `chunk_${chunkId}`,
  text: newChunks[i].text,
  embedding: embeddings[i],
  metadata: {
    ...newChunks[i].metadata,
    chunkIndex: chunkId
  }
  });
  chunkId++;
  }

  // Обновляем метаданные индекса
  index.metadata.totalChunks = index.chunks.length;
  index.metadata.lastUpdate = new Date().toISOString();
  if (embeddings.length > 0) {
  index.metadata.embeddingDimension = embeddings[0].length;
  }

  await logger.log(` Добавлено новых чанков: ${newChunks.length}`);
  await logger.log(` Всего чанков в индексе: ${index.chunks.length}`);
  await logger.log('');

  return { deletedChunks, newChunks: newChunks.length };
}

// Функция для сохранения индекса
async function saveIndex(index, logger) {
  await logger.log('Сохранение индекса...');

  await fs.writeFile(
  CONFIG.indexPath,
  JSON.stringify(index, null, 2),
  'utf-8'
  );

  const sizeInMB = (JSON.stringify(index).length / 1024 / 1024).toFixed(2);
  await logger.log(` Индекс сохранён: ${sizeInMB} MB`);
  await logger.log('');

  return sizeInMB;
}

// Главная функция
async function main() {
  const logger = new Logger(CONFIG.logPath);
  let stats = {
  newFiles: 0,
  modifiedFiles: 0,
  deletedFiles: 0,
  newChunks: 0,
  deletedChunks: 0,
  totalChunks: 0,
  indexSize: '0 MB',
  errors: 0
  };

  try {
  await logger.init();

  // 1. Сканируем изменения
  const { changes, metadata } = await scanChanges(logger);

  stats.newFiles = changes.new.length;
  stats.modifiedFiles = changes.modified.length;
  stats.deletedFiles = changes.deleted.length;

  // Если нет изменений, завершаем работу
  if (changes.new.length === 0 &&
    changes.modified.length === 0 &&
    changes.deleted.length === 0) {
  await logger.log('Изменений не обнаружено. Обновление не требуется.');
  await logger.summary(stats);
  return;
  }

  // 2. Загружаем существующий индекс
  const index = await loadIndex();

  // 3. Инициализируем модель эмбеддингов (только если есть новые/изменённые файлы)
  let embedder = null;
  if (changes.new.length > 0 || changes.modified.length > 0) {
  await logger.log(' Загрузка модели эмбеддингов...');
  embedder = await pipeline('feature-extraction', CONFIG.modelName);
  await logger.log(' Модель загружена');
  await logger.log('');
  }

  // 4. Обрабатываем изменённые файлы
  const newChunks = await processChangedFiles(changes, logger);

  // 5. Генерируем эмбеддинги для новых чанков
  let embeddings = [];
  if (newChunks.length > 0) {
  embeddings = await generateEmbeddings(newChunks, embedder, logger);
  }

  // 6. Обновляем индекс
  const updateStats = await updateIndex(index, changes, newChunks, embeddings, logger);
  stats.newChunks = updateStats.newChunks;
  stats.deletedChunks = updateStats.deletedChunks;
  stats.totalChunks = index.chunks.length;

  // 7. Сохраняем индекс
  stats.indexSize = await saveIndex(index, logger);

  // 8. Обновляем метаданные
  for (const { file, hash } of [...changes.new, ...changes.modified]) {
  metadata.files[file] = { hash, lastUpdate: new Date().toISOString() };
  }
  for (const file of changes.deleted) {
  delete metadata.files[file];
  }
  metadata.lastUpdate = new Date().toISOString();
  await saveMetadata(metadata);

  await logger.log(' Метаданные обновлены');
  await logger.log('');

  // 9. Выводим итоговую статистику
  await logger.summary(stats);

  } catch (error) {
  stats.errors = 1;
  await logger.error(' КРИТИЧЕСКАЯ ОШИБКА', error);
  await logger.summary(stats);
  process.exit(1);
  }
}

// Запуск
main();
