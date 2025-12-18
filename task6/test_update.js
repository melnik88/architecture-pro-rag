import fs from 'fs/promises';
import path from 'path';

// Тестовый скрипт для проверки системы автоматического обновления

const TEST_FILE_PATH = '../task2/knowledge_base/29_тестовый_документ.md';

async function createTestFile() {
  console.log('Создание тестового документа...');

  const testContent = `# Тестовый документ для проверки автоматического обновления

Этот документ создан автоматически для тестирования системы обновления векторного индекса.

## Содержание

Система автоматического обновления должна:
1. Обнаружить этот новый файл
2. Разбить его на чанки
3. Сгенерировать эмбеддинги
4. Добавить в векторный индекс
5. Записать информацию в лог

## Дополнительная информация

Время создания: ${new Date().toISOString()}

Этот документ можно удалить после успешного тестирования системы.
`;

  await fs.writeFile(TEST_FILE_PATH, testContent, 'utf-8');
  console.log(' Тестовый документ создан:', TEST_FILE_PATH);
  console.log('');
  console.log('Теперь запустите обновление индекса:');
  console.log('  npm run update');
  console.log('');
  console.log('или:');
  console.log('  ./run_update.sh');
}

async function modifyTestFile() {
  console.log(' Изменение тестового документа...');

  try {
  const content = await fs.readFile(TEST_FILE_PATH, 'utf-8');
  const modifiedContent = content + `\n\n## Обновление\n\nДокумент был изменён: ${new Date().toISOString()}\n`;

  await fs.writeFile(TEST_FILE_PATH, modifiedContent, 'utf-8');
  console.log(' Тестовый документ изменён');
  console.log('');
  console.log('Запустите обновление индекса снова, чтобы увидеть обработку изменений.');
  } catch (error) {
  console.error(' Ошибка: тестовый файл не найден. Сначала создайте его.');
  }
}

async function deleteTestFile() {
  console.log('Удаление тестового документа...');

  try {
  await fs.unlink(TEST_FILE_PATH);
  console.log(' Тестовый документ удалён');
  console.log('');
  console.log('Запустите обновление индекса снова, чтобы увидеть обработку удаления.');
  } catch (error) {
  console.error(' Ошибка: тестовый файл не найден.');
  }
}

async function checkTestFile() {
  try {
  await fs.access(TEST_FILE_PATH);
  console.log(' Тестовый файл существует:', TEST_FILE_PATH);

  const stats = await fs.stat(TEST_FILE_PATH);
  console.log(' Размер:', stats.size, 'байт');
  console.log(' Изменён:', stats.mtime.toISOString());
  } catch (error) {
  console.log('Тестовый файл не найден');
  }
}

// Главная функция
async function main() {
  const command = process.argv[2];

  console.log('🧪 Тестирование системы автоматического обновления');
  console.log('='.repeat(60));
  console.log('');

  switch (command) {
  case 'create':
  await createTestFile();
  break;

  case 'modify':
  await modifyTestFile();
  break;

  case 'delete':
  await deleteTestFile();
  break;

  case 'check':
  await checkTestFile();
  break;

  default:
  console.log('Использование:');
  console.log('  node test_update.js create  - создать тестовый файл');
  console.log('  node test_update.js modify  - изменить тестовый файл');
  console.log('  node test_update.js delete  - удалить тестовый файл');
  console.log('  node test_update.js check - проверить наличие файла');
  console.log('');
  console.log('Полный цикл тестирования:');
  console.log('  1. node test_update.js create');
  console.log('  2. npm run update');
  console.log('  3. node test_update.js modify');
  console.log('  4. npm run update');
  console.log('  5. node test_update.js delete');
  console.log('  6. npm run update');
  }
}

main();
