import { installCopy } from "./story.mjs";

const story = document.querySelector("#story");
const pairInput = document.querySelector("#pair");
const params = new URLSearchParams(location.search);
installCopy();

pairInput.form.addEventListener("submit", event => {
  event.preventDefault();
  const pair = pairInput.value.trim();
  if (params.get("pair") !== pair) params.delete("period");
  params.set("pair",pair);
  location.search = params.toString();
});
story.addEventListener("click", event => {
  const row = event.target.closest("[data-period]");
  if (row) {
    params.set("period",row.dataset.period);
    location.search = params.toString();
  }
});

async function refresh() {
  let delay = 15000;
  try {
    const response = await fetch(location.href);
    if (!response.ok) throw new Error();
    const page = new DOMParser().parseFromString(await response.text(),"text/html");
    const next = page.querySelector("#story");
    const expanded = new Set([...story.querySelectorAll("details[open]")].map(node => node.closest("section").id));
    for (const node of next.querySelectorAll("details")) node.open = expanded.has(node.closest("section").id);
    story.replaceChildren(...next.childNodes);
    document.querySelector("#network").textContent = page.querySelector("#network").textContent;
    delay = Number(next.dataset.refresh);
  } catch {
    document.querySelector("#network").textContent = "장부 새로고침 실패 · 다시 조회합니다.";
  }
  setTimeout(refresh,delay);
}
if (params.get("pair")) setTimeout(refresh,Number(story.dataset.refresh));
