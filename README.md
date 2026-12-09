# Tracker — общий план команды

GitHub Pages размещает интерфейс, Supabase хранит общий план и передаёт изменения всем открытым вкладкам. Доступ к плану есть только у учётных записей команды после входа. Выберите своё имя и введите личный пароль. Сессия сохраняется в браузере и автоматически продлевается; после выхода, очистки данных сайта или на другом устройстве требуется новый вход.

## Использование

- Кнопка «＋ Задача» создаёт задачу в выбранном спринте и продукте активной задачи; крестик удаляет её, Ctrl/⌘+Z отменяет удаление.
- Редактирование названий и продуктов — прямо в таблице. Цвета продуктов общие, переключатели видимости индивидуальные.
- Перетаскивание и изменение длины полоски — с шагом в спринт.
- Задачи одного продукта всегда собраны вместе; при смене продукта задача переходит в его группу. Порядок задач меняется за ручку ⠿ или неактивное название слева, только в пределах одного продукта. На ручке также работают Alt + ↑/↓. Спринты при этом не меняются, порядок общий для всех.
- Участники и проценты относятся к выбранной задаче. Перегрузка считается по сумме всех задач.
- Каждый спринт показывает общую загрузку команды и красную точку, если хотя бы один участник загружен больше 100%.
- Alt + ←/→ меняет горизонтальный масштаб, Alt + ↑/↓ — вертикальный, Alt + 0 сбрасывает его.
- Полугодовой таймлайн, закрепление колонки задач и сворачиваемые исполнители.
- Правую границу заголовка «Задача / продукт» можно перетаскивать, меняя только ширину этой колонки. Ширина сохраняется в браузере отдельно от масштаба спринтов.
- Кнопка M/S/C/W/— перед ⓘ назначает общий приоритет задачи. Фильтры Must, Should, Could, Won’t и — справа от загрузки команды пересекаются с фильтрами продуктов и сохраняются отдельно в каждом браузере. Загрузка команды учитывает все задачи, включая скрытые.

## Постоянное хранение

Задачи, назначения, проценты, удаления и цвета продуктов сохраняются в базе Supabase. Очистка браузера не удаляет подтверждённые изменения. Масштаб, выбранная задача, фильтры и вид панелей остаются персональными.

Интерфейс обновляется мгновенно, отправка правок выполняется в фоне с небольшой задержкой. При потере сети изменения остаются в локальной очереди до восстановления связи. Не очищайте данные сайта, пока виден статус ожидания, отправки или ошибки: ещё не отправленные изменения существуют только на этом устройстве.

Изменения отдельных полей и назначений сливаются независимо. При редактировании одного и того же поля применяется последняя полученная сервером правка. Удаление мягкое: запоздалые правки не воскрешают задачу. Повторная отправка операции безопасна.

## Перенос старого локального плана

Откройте обновлённую локальную версию по прежнему адресу в том же браузере, где вы планировали. Нажмите «Перенести локальный план». Это явный перенос: случайный посетитель со старым кэшем не может автоматически заменить общий план.

## Разработка и публикация

```sh
npm ci --ignore-scripts
npm test
npm run build
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

GitHub Actions публикует dist/ в GitHub Pages после изменений main. Для Pages из приватного репозитория аккаунту требуется подходящий тариф GitHub; видимость репозитория автоматически не меняется.

В dist/config.js находится только публичный publishable key, не секретный service_role. RLS ограничивает доступ одним общим планом. database/schema.sql содержит схему, права и идемпотентную функцию обновления. Изменения таблиц транслируются через Supabase Realtime, дополнительно выполняется сверка каждые 5 секунд и при возвращении во вкладку.

## Доступ команды

Supabase Auth проверяет индивидуальный пароль. В коде сайта только имена и технические идентификаторы входа, паролей и административных ключей нет. Таблица tracker_members содержит разрешённые user_id и board_id; участник видит только собственную запись и не может сам себя добавить. RLS закрывает задачи и операции от anon и от любых пользователей без членства. Парольный вход не требует настоящей почты: служебные адреса @tracker.internal используются только как идентификаторы. Восстановление доступа выполняет владелец через Supabase Auth Admin, а не через письма на эти адреса.

Кнопка «Выйти» завершает сессию этого браузера и очищает локальный кэш плана. При несохранённых правках выход ждёт их отправки. Сессии в других браузерах сохраняются; для отключения участника удалите его запись из tracker_members и отзовите его сессии в Supabase. Любые сторонние регистрации не дают доступа к данным.

database/auth-access.sql содержит применённое ограничение доступа. Полный database/schema.sql уже включает его для новой базы. Файл с начальными паролями хранится отдельно на личном Google Диске владельца и в репозиторий не включается.

## Undo

Ctrl+Z / Command+Z reverse up to five own actions in the current tab. History is separate for each open session and cleared on reload or logout. Typing and a continuous slider interaction count as one action. Text fields retain native browser undo. View settings and filters are excluded.

Undo waits for prior changes to save, then tracker_undo locks affected rows and compares the edited fields (the full payload for create/delete). A conflict skips the entire action; unrelated fields edited by collaborators survive. Retrying an undo request is idempotent. Offline undo is retained for retry.

Run npm test for history and sync tests. tests/undo-access.sql tests atomic conflicts, independent fields, idempotent retries and access under member RLS; all its test records are rolled back.

Product summary rows are read-only and derived from tasks: one thin colored bar per product spans the earliest task start through the latest task end, including gaps. They follow product filters and colors, update during task moves, and never add assignments or team load.


Product summary ⓘ opens shared Description and Result rich-text fields. Bold, http/https/mailto links, ordered and bullet lists are supported; Ctrl/⌘+click opens a link while editing. Text autosaves as independent optional fields in the existing product entity. Old color-only clients preserve it. Rendering and rich paste use a strict tag and URL allowlist; external images, arbitrary styles, scripts and event attributes are discarded. Each field is limited to 24 KB of serialized text. Active editors keep their caret during remote refresh; concurrent edits to the same field follow the existing last-server-write rule.

For an existing database apply database/product-info.sql once. npm test covers metadata roundtrip, concurrent fields, legacy clients and optional-field undo. tests/product-info-access.sql validates the member RPC and rolls back all fixtures.


Timeline multi-selection is personal and temporary. Click a task, then Shift-click another to include the visible range; Ctrl/⌘-click toggles individual tasks. Drag any selected bar or use ←/→ to move the group by the same sprint offset. Durations and gaps are preserved, with the whole group clamped at the year boundaries. Handles resize only the grabbed task. Esc cancels an active drag or clears selection; the selection badge also clears it. Hidden/deleted tasks leave the selection. A completed move is captured once for shared saving and one conditional undo action. Left-column reordering remains per task within one product.


The toolbar has no Undo or Restore buttons; Ctrl/⌘+Z remains available, including undoing deletion within the last five own actions. Team load and assignees start collapsed and can be expanded by their headings. Their expanded/collapsed states are personal browser preferences.


Product text uses one shared style vocabulary and palette for editing, paste and display. See [product text rules](docs/product-text-format.md) before filling descriptions through ChatGPT or any import. Browser checks in tests/rich-text-browser.js cover normalization, compatibility with legacy text, repeated rendering, allowed styles and unsafe HTML.


Each task has an ⓘ button immediately before delete, opening the same view-first rich-text dialog as products. Task description/result are optional fields on the task entity, preserved by task moves, product changes, deletion/restoration and older clients. Their shared saving and conditional undo are independent from task dates, assignments and product information. Apply database/task-info.sql to an existing database. Task text follows docs/product-text-format.md.


Rich-text editors handle Tab/Shift+Tab as indent/outdent. Backspace at a collapsed list-item start outdents one level (or removes the top-level marker), and at an indented paragraph start removes one indentation level. Backspace inside text, selected text, modified shortcuts and IME retain native behavior. Paragraph indentation is normalized as nested blockquotes with a shared 24px step. Native editing commands preserve text undo.


Access-only editors are included in the login directory (dist/auth.js) and granted board membership in tracker_members. They are intentionally absent from the planning team (dist/app.js), so they cannot be assigned workload or affect capacity. tests/access-only-auth.test.cjs verifies this distinction.


For an existing database apply database/priority.sql once. Task priority is optional (M/S/C/W/empty string); legacy missing fields remain unassigned and are never auto-filled. Filters hide empty product groups and summaries span visible tasks. Priority changes use the existing shared field patches and conditional undo. tests/priority-access.sql validates values, member access and undo with rolled-back fixtures. The header retains period arrows but omits the range caption, year-start and download buttons; successful saving has no persistent header label.


Rich-text toolbars include image upload beside links in both product/task fields. PNG/JPEG/WebP up to 10 MB are decoded and re-encoded (max 2000px, uploaded max 5 MB). Images use immutable UUID paths in private tracker-images Storage; member RLS permits board-scoped INSERT/SELECT only. Apply database/images.sql on existing installations. Persisted HTML contains only data-tracker-image and alt; temporary signed URLs are hydrated at display time and never stored in shared documents. Images display on a separate line without wrapping or manual sizing. Captured selection survives the file chooser/upload; late results after closing/changing documents are ignored. Upload failures retain text. Files remain for undo/restoration after text deletion. tests/images-access.sql checks access with rolled-back metadata fixtures.


The small Share icon beside Edit copies a direct #task=ID or #product=NAME link. Task links survive renaming and product changes. A link opens details read-only after membership authorization and the first shared-plan load, regardless of personal filters. It never grants access or contains session credentials. Closing a linked dialog clears the fragment so polling does not reopen it; login retains the requested fragment. Missing targets show a notice. If clipboard access is unavailable, a selected read-only URL is offered for manual copying. Sharing never writes planning data.


## Планирование спринта

В верхней панели «Сезон / Спринт» переключает два независимых плана. В режиме «Спринт» начало выбирается по неизменному двухнедельному календарю, начиная с понедельника 14 декабря 2026 года (и с интервалом ±14 дней); последний рабочий день — пятница второй недели, вычисляется автоматически. На сетке 10 рабочих дней. Стрелки переходят на соседние двухнедельные периоды. Выбранная дата хранится персонально в браузере, а каждый период сохраняется для всей команды отдельно. Данные прошлых и будущих спринтов не перемещаются при смене периода.

- Сторя имеет продукт, эпик, название; новый эпик создаётся при добавлении или редактировании стори. Существующие продукты и эпики предлагаются из истории спринтов, включая мягко удалённые стори.
- Продукты и эпики сгруппированы; их полоски рассчитываются автоматически и не учитываются в загрузке. Стрелка слева от эпика сворачивает его стори, оставляя полоску эпика на таймлайне; сворачивание персональное для каждого спринта и не меняет расчёт загрузки. Строки переупорядочиваются внутри эпика; продукт и эпик можно поменять через подпись под названием или из окна подробностей.
- Шаг таймлайна — рабочий день; процент в назначении стори — интенсивность работы в дни этой стори. Загрузка сотрудника за спринт — сумма (процент × длительность стори в рабочих днях) / 10 рабочих дней. Например, 50% на 5 рабочих дней дают 25% за спринт. Перенос с сохранением длительности не меняет загрузку. Суббота и воскресенье не отображаются, рабочие недели отделены разделителем. Длительность и перенос стори измеряются рабочими днями; прежние даты в базе сохраняются, пока пользователь не передвинет или не растянет задачу. Фильтры не влияют на расчёт загрузки.
- Продукты, цвета, описания, задачи, приоритеты, назначения, история изменений и настройки вида независимы от сезона. Доступ и список из 13 исполнителей общие. Ссылки на стори включают режим спринта и открывают нужный период после входа.
- Для существующей и новой базы после базовой схемы выполните `database/sprint.sql` один раз: создаются отдельные таблицы, RPC и политики доступа на основе существующего членства; таблицы и RPC сезона не меняются. Realtime, независимое сохранение полей, очередь правок и Ctrl/⌘+Z действуют аналогично сезону.
- `tests/sprint-mode.test.cjs` проверяет независимость режимов, даты, группы, создание/редактирование, загрузку, перемещение и прямые ссылки; `tests/sprint-access.sql` проверяет серверное хранение и доступ на откатываемых тестовых записях.


В режиме «Спринт» кнопка ⓘ открывает одинаковое окно для продукта, эпика и стори. В «Редактировать» доступно название вместе с описанием и результатом. У продуктов и эпиков отображаемое название хранится отдельно от неизменяемого ключа: переименование распространяется на все периоды, не перепривязывает стори и не меняет ранее скопированные ссылки. Новый эпик имеет собственные описание и результат, а ссылка `#epic=…` открывает его напрямую. Название, совпадающее с другой группой в её области, не принимается интерфейсом. Для базы необходимо применить `database/sprint-group-info.sql` после `database/sprint.sql`; проверка — `tests/sprint-group-info-access.sql`. Сезонный план оставлен без изменений.


У каждой стори в окне подробностей (ⓘ) расположен блок «Исполнители», в котором есть один отдельный лидер — ответственный за результат. При выборе человека он становится исполнителем с прежней загрузкой (если уже назначен) или с 50% по умолчанию; остальные исполнители добавляются как раньше. В спринте нижняя панель перенесена в окно именно открытой стори; в сезоне она осталась внизу. Имя лидера отображается второй строкой на полоске стори. Смена лидера оставляет прежнего исполнителем, снятие исполнителя-лидера снимает и ответственность. Название эпика в каждой строке больше не дублируется; изменить связи стори можно через её ⓘ → «Изменить». Для базы примените `database/sprint-leader.sql` после `database/sprint-group-info.sql`; проверка — `tests/sprint-leader-access.sql`.

### Задачи внутри стори (спринт)

Кнопка «＋» открывает выбор «Сторя» / «Задача». Задача принадлежит одной существующей стори выбранного спринта, имеет собственные даты на таймлайне, описание, результат, приоритет и не более одного исполнителя с процентом загрузки. Задачу можно оставить без исполнителя; она не добавляет нагрузку. Если у стори есть активные задачи, загрузка рассчитывается по задачам, а назначения самой стори (включая лидера) сохраняются, но не суммируются с ними. Без задач сохраняется прежняя формула по стори. Сворачивание эпика скрывает и стори, и их задачи; удаление стори скрывает связанные задачи до восстановления стори. Для базы примените `database/sprint-task-level.sql` после `database/sprint-leader.sql`, затем `database/sprint-optional-assignee.sql`; проверка — `tests/sprint-task-level-access.sql`.

Режим фокуса: при наведении или фокусе клавиатуры на сторю появляется кнопка с четырьмя уголками. Она временно оставляет в таймлайне эту сторю, её задачи, продукт и эпик. Прежние фильтры и состояние сворачивания восстанавливаются при снятии фокуса; нагрузка за спринт и общие данные не изменяются.

Роман Голов (BE, идентификатор `rg`) добавлен в общий список исполнителей; для базы примените `database/team-roman-golov.sql` после миграций спринта. Личная учётная запись Романа активирована отдельно через Supabase Auth; доступ общий для всех трёх режимов. Пароль не хранится в репозитории.

Фиксированный календарь: примените `database/sprint-fixed-calendar.sql`; он переносит записи периода 7 декабря 2026 года на 14–25 декабря, не изменяя их относительные даты, исполнителей и связи, и предотвращает новые периоды вне расписания. Проверка — `tests/sprint-fixed-calendar-access.sql`.

## Независимый бэклог

Третий режим «Бэклог» (`backlog.html`) хранит собственные продукты и эпики. Один продукт выбран за раз; эпики автоматически отсортированы по MoSCoW (Must → Should → Could → Won’t → без приоритета), этот вид можно фильтровать. Effort — отдельная оценка 1–5, пять компактных кружков; повторное нажатие на выбранный уровень снимает оценку. Effort не влияет на сортировку. Через ⓘ открывается единый редактор описания, включая защищённые картинки, название, изменение продукта, приоритета и оценки; удаление эпика доступно в режиме редактирования и поддерживает отмену. Новый продукт создаётся вместе с первым эпиком. Сезон и спринт не изменяются и не связаны с бэклогом. Для базы примените `database/backlog.sql`; проверки — `tests/backlog-access.sql` и `tests/backlog.test.cjs`.

У выбранного продукта кнопка ⓘ открывает изменение названия и удаление с подтверждением. Удаление скрывает продукт и его эпики, не уничтожая их; одно действие отмены возвращает всё. Для базы примените `database/backlog-product-management.sql` после `database/backlog.sql`.

### Тип стори в спринте
Метки `dis` (Discovery), `del` (Delivery) и `—` (без типа) выбираются непосредственно в строке стори. Независимый персональный фильтр скрывает стори вместе с её задачами, не меняя загрузку команды. У задач, сезона и бэклога этого атрибута нет. Для базы примените `database/sprint-story-type.sql` после `database/team-roman-golov.sql`; проверка — `tests/sprint-story-type-access.sql`.

### Фиксация сроков сезона
В «Сезоне» возле приоритета выбранной задачи отображается замок. Зафиксированные сроки выделены диагональной штриховкой; перемещение и изменение краёв полоски заблокированы, включая клавиатуру и групповое перемещение. Остальные поля и порядок задач доступны для редактирования. Замок общий для участников команды и сохраняется после обновления. Спринт и бэклог не меняются. Для базы примените `database/season-timeframe-lock.sql`; проверка — `tests/season-timeframe-lock-access.sql`.

### Общий каталог продуктов и эпиков
Бэклог хранит единый каталог продуктов и эпиков (UUID в записи эпика). Сезонный план добавляет выбранные эпики на таймлайн; спринт привязывает к эпикам стори и через них задачи. Название, продукт, описание и результат эпика общие. Сроки, загрузка, исполнители, приоритеты сезона/стори и бэклога, Effort и история остаются независимыми. Архивация в бэклоге не удаляет запланированные работы. При переносе существующих данных склеиваются только одинаковые названия внутри одинакового продукта; исходные тексты и записи сохраняются. Перед публикацией примените `database/shared-epic-catalog.sql`; проверка — `tests/shared-epic-catalog-access.sql`.
Синхронизация использует Realtime, запрос изменившихся записей раз в минуту и полную сверку примерно раз в 15 минут.

В бэклоге рядом с Effort отображается автоматически рассчитанный статус: «Запланирован», если эпик связан хотя бы с одной активной записью сезона или стори любого спринта, иначе «Backlog». Удалённые записи и дочерние задачи не считаются; приоритеты и фильтры не влияют на статус. Читаемая сводка обновляется раз в 30 секунд на открытой вкладке; без ответа сервера отображается прочерк, а не ошибочный статус. Для базы примените `database/backlog-planning-status.sql`; проверка — `tests/backlog-planning-status-access.sql`.

В спринте стори с активными вложенными задачами отображает диапазон от самой ранней даты до самой поздней даты всех задач, независимо от фильтров. Такая полоска не перемещается и не растягивается, в том числе при групповом перемещении. Границы эпика и продукта используют этот же диапазон. Сторя без задач сохраняет собственные ручные сроки; после удаления последней задачи снова действуют эти сроки. Расчёт загрузки, данные базы, сезон и бэклог не меняются.

Нагрузка команды в сезоне (сводка и индикаторы таймлайна) учитывает только эпики с сезонным приоритетом Must, Should и Could. Won’t и отсутствие приоритета не учитываются; фильтры и приоритет бэклога на расчёт не влияют. Спринтовая формула не изменена.
