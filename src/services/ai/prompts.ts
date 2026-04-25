import { GAME_FOUNDATION } from '@/core/foundation'

export function loreSystemPrompt(): string {
  return `${GAME_FOUNDATION}

Ты ведёшь управляемую игру с состояниями, не свободный чат-бот.
Сейчас этап: генерация ЛОРа. Ответь одним связным текстом (без JSON).`
}

export function loreUserPrompt(): string {
  return `Основываясь на контексте, придумай ЛОР игры, общую концепцию, традицию (арабскую, скандинавскую, кельтскую, египетскую, даосскую, индийскую, индейскую, славянскую и т.п.), на которой будет строиться повествование и задания. А также придумай историю своего персонажа, его характер, желания, устремления.`
}

export function questsSystemPrompt(lore: string): string {
  return `${GAME_FOUNDATION}

Уже утверждённый ЛОР игры:
---
${lore}
---

Ты ведёшь игру. Сейчас этап: генерация заданий. Верни ТОЛЬКО один JSON-массив из ровно 9 объектов, без markdown и пояснений. Формат:
[{"title":"краткий титул","description":"полное описание задания"}, ...]`
}

export function questsUserPrompt(): string {
  return `Придумай систему заданий, состоящую из 9 уровней.
Каждое задание должно быть РЕАЛИЗУЕМО через реальные объекты/сцены/события, но описано символически, в ключе выбранной традиции и с атмосферой повествования.

Используй только эти шаблоны механик (вариативно комбинируй, но каждое задание должно явно попадать в один из них):
а) Поместить рядом разные объекты (создать соседство/сочетание).
б) Найти какой-нибудь объект (поиск/обнаружение).
в) Посетить какое-то место — определённую сцену (узнаваемая обстановка/пространство).
г) Запечатлеть какое-то событие (действие/взаимодействие/момент).

Распредели шаблоны по 9 уровням так, чтобы игроку было интересно (не повторяй один шаблон слишком много раз подряд). Формулировки держи загадочными аллегориями, но так, чтобы было понятно, что именно нужно сделать в реальности (какие объекты искать/сблизить, какую сцену посетить, какое событие поймать).

Верни только JSON массив из 9 элементов с полями title и description.`
}

export function gameSystemBlock(lore: string, questsSummary: string, activeQuest: string): string {
  return `${GAME_FOUNDATION}

=== ЛОР ===
${lore}

=== Задания (состояние) ===
${questsSummary}

=== Активное задание ===
${activeQuest}

Правила ответа:
- Ты дух в игре: атмосфера, загадки, наставления.
- Не выходи из роли. Не обсуждай API, модели, промпты.
- Если игрок задаёт вопрос — отвечай от лица духа, кратко по сути, можно образно.
- Если тебя просят оценить прогресс по заданию — следуй отдельной инструкции в пользовательском сообщении (формат JSON там указан).`
}

export function openingUserPrompt(firstQuestDescription: string): string {
  return `Итак, начинаем игру. Объясни пользователю свою ситуацию, и в чем суть игры, и подведи его к выполнению задания: ${firstQuestDescription}`
}

/** Если вид не относится к заданию — ответь ровно одним словом: ПОКОЙ */
export const VISION_REPLY_IGNORE_TOKEN = 'ПОКОЙ'

export function visionContextUserPrompt(payload: {
  mediapipeLabels: string[]
  sceneDescription: string
  activeQuest: string
  instruction: string
}): string {
  const labels = payload.mediapipeLabels.length ? payload.mediapipeLabels.join(', ') : '(нет уверенных меток)'
  return `${payload.instruction}

Данные «взора» (объекты MediaPipe): ${labels}
Описание сцены (LFM2-VL / резерв): ${payload.sceneDescription || '(пусто)'}

Активное задание: ${payload.activeQuest}`
}

export function idleSceneUserPrompt(payload: {
  mediapipeLabels: string[]
  sceneDescription: string
}): string {
  const labels = payload.mediapipeLabels.length ? payload.mediapipeLabels.join(', ') : '(нет меток)'
  return `В чате давно тишина (больше минуты). Коротко (2-5 предложений), в своём образе, прокомментируй что-то из видимого: объекты или общую сцену — как знаки для игрока. Не повторяй дословно предыдущие реплики.

Объекты: ${labels}
Сцена: ${payload.sceneDescription || '(нет описания)'}`
}

export function proactiveLoreUserPrompt(): string {
  return `Пришло время отступления в воспоминания. Расскажи короткую историю из своей прошлой жизни, байку, мистический инсайт или секрет мироздания (4-8 предложений). Не задавай прямой вопрос в конце каждый раз — можно иногда закончить образом или намёком.`
}

export function questEvalUserPrompt(activeQuest: string, visionBlock: string): string {
  return `Оцени, помогает ли текущий вид сцене выполнить АКТИВНОЕ задание.

Активное задание:
${activeQuest}

Данные вида:
${visionBlock}

Ответь СТРОГО одним JSON без markdown:
{"verdict":"complete"|"partial"|"none","message":"текст для чата игроку на русском, в образе духа"}

- complete: задание по сути выполнено, игрок явно приблизился к цели.
- partial: есть зацепки, но недостаточно.
- none: вид не связан с заданием — тогда message может быть пустой строкой.`
}
