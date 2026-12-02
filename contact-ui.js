(function () {
  var params = new URLSearchParams(location.search);
  var intent = params.get("intent");
  var courseId = params.get("course");
  var catalog = window.MC_CATALOG;
  var course = null;
  if (catalog && courseId) {
    course = catalog.courses.find(function (item) { return item.id === courseId; }) || null;
  }

  if (intent === "train" || intent === "build" || intent === "both") {
    var radio = document.querySelector('input[name="intent"][value="' + intent + '"]');
    if (radio) radio.checked = true;
  }

  var subject = "MasterCallers inquiry";
  var button = document.getElementById("send");
  var box = document.getElementById("course-context");

  if (course) {
    var unit = course.unit === "team" ? "per team" : course.unit === "operator" ? "per operator" : "per person";
    var price = "$" + course.price + " " + unit;
    subject = course.action === "team"
      ? "Team session: " + course.title
      : "Next class: " + course.title;
    box.hidden = false;
    box.innerHTML =
      "<p><strong>" + course.title + "</strong></p>" +
      "<p class=\"price\">" + price + "</p>" +
      "<p>" + (course.action === "team"
        ? "This requests a private team session. The rate is $250 per team."
        : "No date is on the calendar yet. This asks about the next class.") +
      " The email subject will include this class.</p>";
    if (button) {
      button.textContent = course.action === "team" ? "Request a team session" : "Ask about the next class";
    }
  } else if (intent === "train" && button) {
    subject = "Team training";
    button.textContent = "Ask about team training";
    box.hidden = false;
    box.innerHTML = "<p>Training for your team. Tell us who is coming and what they need to leave able to do. This opens an email. Nothing is stored here.</p>";
  }

  var form = document.getElementById("inquiry");
  if (form) {
    form.action = "mailto:support@mastercallers.ai?subject=" + encodeURIComponent(subject);
  }
})();
