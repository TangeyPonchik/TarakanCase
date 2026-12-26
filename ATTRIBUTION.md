# Атрибуция и лицензии

TarakanCase — неофициальный фанатский симулятор. Он не связан с Valve Corporation, не одобрен ею и не использует её платёжные или торговые сервисы.

## Игровой контент

- **Counter-Strike, CS:GO, CS2, названия кейсов и скинов, игровые изображения** — товарные знаки и интеллектуальная собственность **Valve Corporation** (и/или её лицензиаров). Все права защищены.
- **Официальные рендеры** 84 скинов и 6 кейсов взяты с официального Steam CDN:
  `https://community.cloudflare.steamstatic.com/economy/image/<hash>` (резервный хост — `community.akamai.steamstatic.com`).
  Для сайта загружены версии с официальными размерными суффиксами `/1024fx768f` (скины) и `/600fx450f` (кейсы) и перекодированы в WebP без изменения изображения. Оригинальные имена, редкости и привязка к кейсам — из игровых данных; ничего не дорисовывалось.
- Исходные URL, id и имена сохранены в [`_research/assets.json`](_research/assets.json); копии официальных PNG (512×384 и 256×198) — в [`_research/images/`](_research/images/). Отчёт о загрузке — в [`_research/local-assets-report.json`](_research/local-assets-report.json), методика — в [`docs/research.md`](docs/research.md).
- Использование ограничено некоммерческим фанатским симулятором с явной атрибуцией. Если вы правообладатель и хотите изменить или убрать материалы, это можно сделать без изменения кода: все рендеры лежат в `assets/items` и `assets/cases`, данные — в `js/data.js`.

## Набор данных

- **ByMykel/CSGO-API** — <https://github.com/ByMykel/CSGO-API> — неофициальный JSON-набор предметов Counter-Strike, собранный из игровых файлов. Лицензия MIT; текст — в [`docs/LICENSE-ByMykel-CSGO-API.txt`](docs/LICENSE-ByMykel-CSGO-API.txt).
- Использованы поля `id`, `name`, `rarity`, `image`, `contains`, `contains_rare`, `weapon`; русские подзаголовки кейсов, цены в жуках, веса редкостей и оформление — авторские для TarakanCase.

## Шрифты

- **Unbounded** — © 2022 The Unbounded Project Authors — SIL Open Font License 1.1, текст: [`assets/fonts/LICENSE-Unbounded.txt`](assets/fonts/LICENSE-Unbounded.txt).
- **Onest** — © 2021 The Onest Project Authors — SIL Open Font License 1.1, текст: [`assets/fonts/LICENSE-Onest.txt`](assets/fonts/LICENSE-Onest.txt).
- Сайт использует локальные сабсеты woff2 (кириллица + латиница), полученные через Google Fonts CSS API.

## Оригинальная графика и код

- **Рокки**, таракан-рокер: `assets/mascot-hero.svg`, `assets/mascot-mini.svg` — оригинальные векторные иллюстрации, нарисованные Максиком для TarakanCase; концепция и палитра описаны в [`docs/mascot.md`](docs/mascot.md).
- **Логотип-иконка** `assets/favicon.svg` и встроенный знак в шапке/подвале — оригинальная графика TarakanCase.
- **Код** (HTML, CSS, JavaScript, `serve.mjs`) и оригинальная графика распространяются по лицензии MIT — см. [`LICENSE`](LICENSE). Лицензия не распространяется на игровой контент Valve и данные ByMykel/CSGO-API, у которых свои условия.

## Звук

Все звуки синтезируются в браузере через Web Audio API в `js/audio.js`. Аудиофайлов сторонних авторов в проекте нет.

## Валюта и отсутствие реальных операций

«Жуки» (Ж) — исключительно внутриигровая условная валюта симулятора. Проект не принимает платежи, не выплачивает деньги, не выводит предметы и не предлагает обмен со Steam. Демо-бонусы в кошельке бесплатны. Оценки предметов в жуках не являются реальной рыночной стоимостью.
