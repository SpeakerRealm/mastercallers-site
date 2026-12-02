(function () {
  var select = document.getElementById("cat-select");
  if (!select) return;

  function categoryId() {
    var id = (location.hash || "").replace("#", "");
    if (!id || id === "catalog") return "lab";
    var node = document.getElementById(id);
    if (!node) return "lab";
    var panel = node.classList.contains("panel") ? node : node.closest(".panel");
    return panel ? panel.id : "lab";
  }

  function sync() {
    var id = categoryId();
    if (select.value !== id) select.value = id;
    document.querySelectorAll(".cat-links a").forEach(function (link) {
      var on = link.getAttribute("href") === "#" + id;
      if (on) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  }

  select.addEventListener("change", function () {
    location.hash = select.value;
  });
  window.addEventListener("hashchange", sync);
  sync();
})();
