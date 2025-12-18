#!/usr/bin/env node
/**
 * Скрипт для замены терминов в базе знаний.
 * Читает словарь замен из terms_map.json и применяет их ко всем файлам в knowledge_base/
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import readline from 'readline';

// Получаем директорию текущего скрипта (аналог __dirname в ES modules)
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Загружает словарь замен из JSON файла
 * @param {string} termsMapPath - путь к файлу terms_map.json
 * @returns {Promise<Object>} словарь замен
 */
async function loadTermsMap(termsMapPath) {
  const data = await fs.readFile(termsMapPath, 'utf-8');
  const json = JSON.parse(data);
  return json.terms;
}

/**
 * Сортирует термины по длине (от длинных к коротким).
 * Это важно для корректной замены, чтобы более длинные фразы
 * заменялись раньше коротких.
 * @param {Object} terms - словарь замен
 * @returns {Array<[string, string]>} отсортированный массив пар [оригинал, замена]
 */
function sortTermsByLength(terms) {
  return Object.entries(terms).sort((a, b) => b[0].length - a[0].length);
}

/**
 * Экранирует специальные символы регулярных выражений
 * @param {string} str - строка для экранирования
 * @returns {string} экранированная строка
 */
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Заменяет термины в тексте.
 * Использует границы слов для точной замены.
 * Для кириллицы используем (?<![а-яёА-ЯЁ]) и (?![а-яёА-ЯЁ]) вместо \b
 * @param {string} text - исходный текст
 * @param {Array<[string, string]>} terms - массив пар [оригинал, замена]
 * @returns {string} текст с заменами
 */
function replaceTermsInText(text, terms) {
  let result = text;

  for (const [original, replacement] of terms) {
    // Проверяем, содержит ли термин кириллицу
    const hasCyrillic = /[а-яёА-ЯЁ]/.test(original);

    let pattern;
    if (hasCyrillic) {
      // Для кириллицы используем lookahead/lookbehind
      // (?<![а-яёА-ЯЁ]) - перед термином не должно быть кириллических букв
      // (?![а-яёА-ЯЁ]) - после термина не должно быть кириллических букв
      pattern = new RegExp(`(?<![а-яёА-ЯЁ])${escapeRegex(original)}(?![а-яёА-ЯЁ])`, 'g');
    } else {
      // Для латиницы используем стандартные границы слов
      pattern = new RegExp(`\\b${escapeRegex(original)}\\b`, 'g');
    }

    result = result.replace(pattern, replacement);
  }

  return result;
}

/**
 * Обрабатывает один файл: читает, заменяет термины, сохраняет.
 * @param {string} filePath - путь к файлу
 * @param {Array<[string, string]>} terms - массив пар [оригинал, замена]
 * @param {boolean} dryRun - если true, не сохраняет изменения
 * @returns {Promise<{changed: boolean, count: number}>}
 */
async function processFile(filePath, terms, dryRun = false) {
  try {
    const originalText = await fs.readFile(filePath, 'utf-8');

    // Применяем замены
    const newText = replaceTermsInText(originalText, terms);

    // Подсчитываем количество замен
    const changesCount = terms.filter(([orig]) => originalText.includes(orig)).length;

    // Проверяем, изменился ли текст
    if (originalText !== newText) {
      if (!dryRun) {
        // Сохраняем изменённый файл
        await fs.writeFile(filePath, newText, 'utf-8');
      }
      return { changed: true, count: changesCount };
    }

    return { changed: false, count: 0 };
  } catch (error) {
    console.error(`Ошибка при обработке файла ${filePath}: ${error.message}`);
    return { changed: false, count: 0 };
  }
}

/**
 * Обрабатывает все .md файлы в директории.
 * @param {string} directory - путь к директории
 * @param {Array<[string, string]>} terms - массив пар [оригинал, замена]
 * @param {boolean} dryRun - если true, не сохраняет изменения
 */
async function processDirectory(directory, terms, dryRun = false) {
  try {
    const files = await fs.readdir(directory);
    const mdFiles = files.filter(f => f.endsWith('.md')).sort();

    if (mdFiles.length === 0) {
      console.log(`В директории ${directory} не найдено .md файлов`);
      return;
    }

    console.log(`\nНайдено ${mdFiles.length} файлов для обработки`);
    console.log(`Режим: ${dryRun ? 'ТЕСТОВЫЙ (без сохранения)' : 'РАБОЧИЙ (с сохранением)'}\n`);

    let totalChanged = 0;
    let totalReplacements = 0;

    for (const file of mdFiles) {
      const filePath = path.join(directory, file);
      const { changed, count } = await processFile(filePath, terms, dryRun);

      if (changed) {
        totalChanged++;
        totalReplacements += count;
        const status = dryRun ? '✓ БУДЕТ ИЗМЕНЁН' : '✓ ИЗМЕНЁН';
        console.log(`${status}: ${file} (${count} замен)`);
      } else {
        console.log(`  БЕЗ ИЗМЕНЕНИЙ: ${file}`);
      }
    }

    console.log('\n' + '='.repeat(60));
    console.log('Итого:');
    console.log(`  Обработано файлов: ${mdFiles.length}`);
    console.log(`  Изменено файлов: ${totalChanged}`);
    console.log(`  Всего замен: ${totalReplacements}`);
    console.log('='.repeat(60) + '\n');
  } catch (error) {
    console.error(`Ошибка при обработке директории: ${error.message}`);
  }
}

/**
 * Запрашивает ввод пользователя
 * @param {string} question - вопрос для пользователя
 * @returns {Promise<string>} ответ пользователя
 */
function askQuestion(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise(resolve => {
    rl.question(question, answer => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/**
 * Основная функция
 */
async function main() {
  try {
    // Определяем пути
    const termsMapPath = path.join(__dirname, 'terms_map.json');
    const knowledgeBaseDir = path.join(__dirname, 'knowledge_base');

    // Проверяем существование файлов
    try {
      await fs.access(termsMapPath);
    } catch {
      console.error(`Ошибка: файл ${termsMapPath} не найден`);
      process.exit(1);
    }

    try {
      await fs.access(knowledgeBaseDir);
    } catch {
      console.error(`Ошибка: директория ${knowledgeBaseDir} не найдена`);
      process.exit(1);
    }

    // Загружаем словарь замен
    console.log('Загрузка словаря замен...');
    const termsDict = await loadTermsMap(termsMapPath);
    console.log(`Загружено ${Object.keys(termsDict).length} терминов для замены`);

    // Сортируем термины по длине
    const termsSorted = sortTermsByLength(termsDict);

    // Спрашиваем пользователя о режиме работы
    console.log('\nВыберите режим работы:');
    console.log('1. Тестовый режим (dry-run) - показать что будет изменено, но не сохранять');
    console.log('2. Рабочий режим - применить изменения и сохранить файлы');

    const choice = await askQuestion('\nВведите номер (1 или 2): ');

    const dryRun = choice !== '2';

    if (dryRun) {
      console.log('\nВНИМАНИЕ: ТЕСТОВЫЙ РЕЖИМ: изменения НЕ будут сохранены');
    } else {
      const confirm = await askQuestion('\nВНИМАНИЕ: файлы будут изменены! Продолжить? (yes/no): ');
      if (!['yes', 'y', 'да'].includes(confirm.toLowerCase())) {
        console.log('Операция отменена');
        process.exit(0);
      }
    }

    // Обрабатываем директорию
    await processDirectory(knowledgeBaseDir, termsSorted, dryRun);

    if (dryRun) {
      console.log('Для применения изменений запустите скрипт снова и выберите рабочий режим (2)');
    }
  } catch (error) {
    console.error(`Критическая ошибка: ${error.message}`);
    process.exit(1);
  }
}

// Запускаем основную функцию
main();
