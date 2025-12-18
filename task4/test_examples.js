import { processQuery} from './rag_bot.js';

// Тестовые запросы
const TEST_QUERIES = {
  successful: [
    {
      query: "Кто создал мультфильм 'Спайклинг в Мгле'?",
      description: "Вопрос о создателях мультфильма"
    },
    {
      query: "Расскажи о персонаже Спайклинг",
      description: "Вопрос о главном персонаже"
    },
    {
      query: "Какие философские темы раскрываются в мультфильме?",
      description: "Вопрос о философии"
    },
    {
      query: "Что символизирует мгла?",
      description: "Вопрос о символизме"
    },
    {
      query: "Какая техника анимации использовалась?",
      description: "Вопрос о технике создания"
    }
  ],
  unknown: [
    {
      query: "Сколько стоил бюджет мультфильма?",
      description: "Информация отсутствует в базе знаний"
    },
    {
      query: "Какая погода была в день премьеры?",
      description: "Нерелевантный вопрос"
    }
  ]
};

// Функция для запуска тестов
async function runTests() {
  console.log('ТЕСТИРОВАНИЕ RAG-БОТА');
  console.log('='.repeat(80));
  console.log('\nБудут протестированы:');
  console.log(`   • ${TEST_QUERIES.successful.length} успешных запросов`);
  console.log(`   • ${TEST_QUERIES.unknown.length} запросов с ответом "Я не знаю"\n`);

  // Тестируем успешные запросы
  console.log('\n' + '='.repeat(80));
  console.log(' УСПЕШНЫЕ ЗАПРОСЫ');
  console.log('='.repeat(80));

  for (let i = 0; i < TEST_QUERIES.successful.length; i++) {
    const test = TEST_QUERIES.successful[i];
    console.log(`\n[Тест ${i + 1}/${TEST_QUERIES.successful.length}] ${test.description}`);

    try {
      await processQuery(test.query);
      await new Promise(resolve => setTimeout(resolve, 2000)); // Пауза между запросами
    } catch (error) {
      console.error(` Ошибка в тесте: ${error.message}`);
    }
  }

  // Тестируем запросы с неизвестными ответами
  console.log('\n' + '='.repeat(80));
  console.log('❓ ЗАПРОСЫ С ОТВЕТОМ "Я НЕ ЗНАЮ"');
  console.log('='.repeat(80));

  for (let i = 0; i < TEST_QUERIES.unknown.length; i++) {
    const test = TEST_QUERIES.unknown[i];
    console.log(`\n[Тест ${i + 1}/${TEST_QUERIES.unknown.length}] ${test.description}`);

    try {
      await processQuery(test.query);
      await new Promise(resolve => setTimeout(resolve, 2000)); // Пауза между запросами
    } catch (error) {
      console.error(` Ошибка в тесте: ${error.message}`);
    }
  }

  // Итоги
  console.log('\n' + '='.repeat(80));
  console.log('🎉 ТЕСТИРОВАНИЕ ЗАВЕРШЕНО');
  console.log('='.repeat(80));
  console.log(`\nВсего выполнено тестов: ${TEST_QUERIES.successful.length + TEST_QUERIES.unknown.length}`);
  console.log('\n Для интерактивного режима запустите: npm start\n');
}

// Главная функция
async function main() {
  try {
    console.log(' Инициализация...\n');
    console.log(' Готово к тестированию\n');
    await runTests();
  } catch (error) {
    console.error(' Критическая ошибка:', error);
    process.exit(1);
  }
}

main();
