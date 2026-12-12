import { DEFAULT_LAUNCH_URL, normalizeLaunchUrl } from "./lib.js"

const input = document.getElementById("launch-url")
const hint = document.getElementById("hint")
const openButton = document.getElementById("open")
const saveButton = document.getElementById("save")

function showHint(text, kind) {
  hint.textContent = text
  hint.dataset.kind = kind ?? ""
}

async function load() {
  const stored = await chrome.storage.local.get({ launchUrl: DEFAULT_LAUNCH_URL })
  input.value = stored.launchUrl
}

async function save() {
  const result = normalizeLaunchUrl(input.value)
  if (!result.ok) {
    showHint(result.error, "error")
    return null
  }
  await chrome.storage.local.set({ launchUrl: result.url })
  input.value = result.url
  showHint("تم حفظ رابط التشغيل.", "ok")
  return result.url
}

async function openCompanion() {
  const url = await save()
  if (!url) return
  await chrome.tabs.create({ url })
  window.close()
}

openButton.addEventListener("click", () => void openCompanion())
saveButton.addEventListener("click", () => void save())
input.addEventListener("keydown", (event) => {
  if (event.key === "Enter") void openCompanion()
})

void load()
