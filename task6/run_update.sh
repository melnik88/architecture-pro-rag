#!/bin/bash

# Скрипт для запуска обновления векторного индекса
# Использование: ./run_update.sh

set -e  # Прерывать выполнение при ошибках

# Цвета для вывода
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Директория скрипта
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$SCRIPT_DIR"

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  Запуск обновления векторного индекса${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""

# Проверка наличия Node.js
if ! command -v node &> /dev/null; then
  echo -e "${RED}Node.js не установлен!${NC}"
  echo "Установите Node.js: https://nodejs.org/"
  exit 1
fi

echo -e "${YELLOW}Проверка зависимостей...${NC}"

# Проверка наличия node_modules
if [ ! -d "node_modules" ]; then
  echo -e "${YELLOW}Установка зависимостей...${NC}"
  npm install
  echo ""
fi

# Создание директории для логов
mkdir -p logs

echo -e "${GREEN}Запуск обновления...${NC}"
echo ""

# Запуск скрипта обновления
if node update_index.js; then
  echo ""
  echo -e "${GREEN}Обновление завершено успешно!${NC}"

  # Показываем последний лог
  LATEST_LOG=$(ls -t logs/update_*.log 2>/dev/null | head -n 1)
  if [ -n "$LATEST_LOG" ]; then
    echo ""
    echo -e "${YELLOW}Последний лог: $LATEST_LOG${NC}"
    echo -e "${YELLOW}Для просмотра: cat $LATEST_LOG${NC}"
  fi

  exit 0
else
  echo ""
  echo -e "${RED}Обновление завершилось с ошибкой!${NC}"

  # Показываем последний лог
  LATEST_LOG=$(ls -t logs/update_*.log 2>/dev/null | head -n 1)
  if [ -n "$LATEST_LOG" ]; then
    echo ""
    echo -e "${RED}Проверьте лог: $LATEST_LOG${NC}"
    echo ""
    echo -e "${YELLOW}Последние строки лога:${NC}"
    tail -n 20 "$LATEST_LOG"
  fi

  exit 1
fi
