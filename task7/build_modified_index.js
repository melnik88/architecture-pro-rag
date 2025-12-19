const fs = require('fs');
const path = require('path');
const natural = require('natural');

// Конфигурация
const KNOWLEDGE_BASE_DIR = path.join(__dirname, 'knowledge_base_modified');
const OUTPUT_FILE = path.join(__dirname, 'vector_index_modified.json');
const CHUNK_SIZE = 500; // размер чанка в символах

// Инициализация TF-IDF
const TfIdf = natural.TfIdf;
const tfidf = new TfIdf();

// Функция для чтения всех markdown файлов
function readMarkdownFiles(dir) {
  const files = fs.readdirSync(dir);
  const documents = [];

  files.forEach(file => {
  if (file.endsWith('.md')) {
  const filePath = path.join(dir, file);
  const content = fs.readFileSync(filePath, 'utf-8');
  documents.push({
    filename: file,
    content: content
  });
  }
  });

  return documents;
}

// Функция для разбиения текста на чанки
function splitIntoChunks(text, chunkSize) {
  const chunks = [];
  const paragraphs = text.split('\n\n');
  let currentChunk = '';

  paragraphs.forEach(paragraph => {
  if ((currentChunk + paragraph).length > chunkSize && currentChunk.length > 0) {
  chunks.push(currentChunk.trim());
  currentChunk = paragraph;
  } else {
  currentChunk += (currentChunk ? '\n\n' : '') + paragraph;
  }
  });

  if (currentChunk.trim()) {
  chunks.push(currentChunk.trim());
  }

  return chunks;
}

// Основная функция индексации
function buildIndex() {
  console.log('Начало индексации модифицированной базы знаний...');
  console.log(`Директория: ${KNOWLEDGE_BASE_DIR}`);

  // Читаем все документы
  const documents = readMarkdownFiles(KNOWLEDGE_BASE_DIR);
  console.log(`Найдено документов: ${documents.length}`);

  // Создаём чанки и добавляем в TF-IDF
  const chunks = [];
  let chunkId = 0;

  documents.forEach(doc => {
  const docChunks = splitIntoChunks(doc.content, CHUNK_SIZE);
  console.log(`Файл ${doc.filename}: ${docChunks.length} чанков`);

  docChunks.forEach(chunkText => {
  chunks.push({
    id: chunkId++,
    text: chunkText,
    source: doc.filename,
    length: chunkText.length
  });
  tfidf.addDocument(chunkText);
  });
  });

  console.log(`Всего создано чанков: ${chunks.length}`);

  // Создаём векторный индекс
  const index = {
  chunks: chunks,
  metadata: {
  totalChunks: chunks.length,
  totalDocuments: documents.length,
  chunkSize: CHUNK_SIZE,
  createdAt: new Date().toISOString(),
  knowledgeBaseType: 'modified_with_gaps'
  }
  };

  // Сохраняем индекс
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(index, null, 2));
  console.log(`Индекс сохранён в: ${OUTPUT_FILE}`);

  // Статистика
  const stats = {
  totalChunks: chunks.length,
  totalDocuments: documents.length,
  avgChunkLength: chunks.reduce((sum, c) => sum + c.length, 0) / chunks.length,
  documentsProcessed: documents.map(d => d.filename)
  };

  fs.writeFileSync(
  path.join(__dirname, 'indexing_stats_modified.json'),
  JSON.stringify(stats, null, 2)
  );

  console.log('\nСтатистика индексации:');
  console.log(`- Документов: ${stats.totalDocuments}`);
  console.log(`- Чанков: ${stats.totalChunks}`);
  console.log(`- Средняя длина чанка: ${Math.round(stats.avgChunkLength)} символов`);
  console.log('\nИндексация завершена успешно!');
}

// Запуск
try {
  buildIndex();
} catch (error) {
  console.error('Ошибка при индексации:', error);
  process.exit(1);
}
