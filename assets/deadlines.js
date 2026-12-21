// The claim deadline calculator (/tools/claim-deadline-calculator/).
//
// Day counts come from the page (data-* on the form), which the build fills from the app's
// ClaimRules.swift, so the site and the app give the same dates. Dates are calendar days in the
// visitor's own time zone: a deadline is the whole due day, as in the app.
(function () {
  "use strict";
  var form = document.getElementById("deadline-calculator");
  if (!form) return;

  var askDays = Number(form.dataset.askDays);
  var askTargetDays = Number(form.dataset.askTargetDays);
  var supportDays = Number(form.dataset.supportDays);
  var fileDays = Number(form.dataset.fileDays);
  var input = form.querySelector("input[type=date]");
  var results = document.getElementById("deadline-results");
  var MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
  var WEEKDAYS = "Sun Mon Tue Wed Thu Fri Sat".split(" ");

  function today() {
    var now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function parse(value) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  }

  function addDays(day, n) {
    return new Date(day.getFullYear(), day.getMonth(), day.getDate() + n);
  }

  function iso(day) {
    return day.getFullYear() + "-" + pad(day.getMonth() + 1) + "-" + pad(day.getDate());
  }

  function pad(n) {
    return (n < 10 ? "0" : "") + n;
  }

  // "Mon, Dec 28", with the year only when it isn't this year: the app's "Dec 8" style.
  function label(day) {
    var text = WEEKDAYS[day.getDay()] + ", " + MONTHS[day.getMonth()] + " " + day.getDate();
    return day.getFullYear() === today().getFullYear() ? text : text + ", " + day.getFullYear();
  }

  // Whole days between two local dates, safe across daylight saving changes.
  function daysBetween(a, b) {
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  }

  // The app's wording (DeadlineText.daysLeft).
  function left(due) {
    var days = daysBetween(today(), due);
    if (days < 0) return { text: "Passed", passed: true };
    if (days === 0) return { text: "Due today" };
    return { text: days === 1 ? "1 day left" : days + " days left" };
  }

  function googleLink(title, day, details) {
    var start = iso(day).replace(/-/g, "");
    var end = iso(addDays(day, 1)).replace(/-/g, "");
    return "https://calendar.google.com/calendar/render?action=TEMPLATE" +
      "&text=" + encodeURIComponent(title) +
      "&dates=" + start + "/" + end +
      "&details=" + encodeURIComponent(details);
  }

  // One .ics file with both deadlines, all-day, each with a reminder 2 days before.
  function icsFile(events) {
    var stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Host Cover//Claim deadlines//EN", "CALSCALE:GREGORIAN"];
    events.forEach(function (event, i) {
      lines.push(
        "BEGIN:VEVENT",
        "UID:" + iso(event.day).replace(/-/g, "") + "-" + i + "-" + Math.random().toString(36).slice(2) + "@gethostcover.com",
        "DTSTAMP:" + stamp,
        "DTSTART;VALUE=DATE:" + iso(event.day).replace(/-/g, ""),
        "DTEND;VALUE=DATE:" + iso(addDays(event.day, 1)).replace(/-/g, ""),
        "SUMMARY:" + escapeIcs(event.title),
        "DESCRIPTION:" + escapeIcs(event.details),
        "TRANSP:TRANSPARENT",
        "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + escapeIcs(event.title), "TRIGGER:-P2D", "END:VALARM",
        "END:VEVENT"
      );
    });
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
  }

  // iCalendar lines stop at 75 octets; longer ones continue on lines starting with a space.
  function fold(line) {
    var out = [];
    while (line.length > 70) {
      out.push(line.slice(0, 70));
      line = " " + line.slice(70);
    }
    out.push(line);
    return out.join("\r\n");
  }

  function escapeIcs(text) {
    return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  }

  function row(dayLabel, title, body, due, google) {
    var li = document.createElement("li");
    if (due) {
      var status = left(due);
      li.className = status.passed ? "is-passed" : "";
      li.innerHTML = '<span class="when"></span><strong></strong><span class="status"></span><p></p>';
      li.querySelector(".status").textContent = status.text;
    } else {
      li.innerHTML = '<span class="when"></span><strong></strong><p></p>';
    }
    li.querySelector(".when").textContent = dayLabel;
    li.querySelector("strong").textContent = title;
    li.querySelector("p").textContent = body;
    if (google) {
      var a = document.createElement("a");
      a.href = google;
      a.target = "_blank";
      a.rel = "noopener";
      a.className = "small";
      a.textContent = "Add to Google Calendar";
      li.querySelector("p").appendChild(document.createTextNode(" "));
      li.querySelector("p").appendChild(a);
    }
    return li;
  }

  var download = null;

  function render() {
    var checkout = parse(input.value);
    results.hidden = !checkout;
    if (!checkout) return;
    var askBy = addDays(checkout, askDays);
    var askTarget = addDays(checkout, Math.min(askTargetDays, askDays));
    var supportBy = addDays(checkout, Math.min(supportDays, fileDays));
    var fileBy = addDays(checkout, fileDays);

    var targetTitle = "Aim to ask the guest to pay for damage";
    var targetDetails = "Send the guest a payment request in Airbnb's Resolution Center by today (" + askTargetDays +
      " days after the " + MONTHS[checkout.getMonth()] + " " + checkout.getDate() + " checkout), so their " +
      form.dataset.responseHours + " hours to answer end before Airbnb's day " + askDays + ". Attach before and after photos and proof of cost.";
    var askTitle = "Last day to ask the guest to pay for damage";
    var askDetails = "Last day to send the guest a payment request in Airbnb's Resolution Center (" + askDays +
      " days after the " + MONTHS[checkout.getMonth()] + " " + checkout.getDate() + " checkout). Attach before and after photos and proof of cost.";
    var fileTitle = "Last day to ask Airbnb to step in";
    var fileDetails = "If the guest didn't pay, this is the last day (" + fileDays +
      " days after checkout) under Airbnb's Host Damage Protection Terms. Its help center asks for documentation within " +
      supportDays + " days of the damage, so don't wait for this date.";

    var list = results.querySelector("ol");
    list.innerHTML = "";
    list.appendChild(row(label(checkout), "Checkout",
      "Take your after photos before the cleaner resets the room. A close-up of each damaged item, plus a wide shot.", null, null));
    list.appendChild(row(label(askTarget), "Aim to ask the guest to pay, day " + askTargetDays,
      "Send the request through the Resolution Center with your photos and receipts. The guest has " +
      form.dataset.responseHours + " hours to respond, and asking by now lets that finish before Airbnb's day " + askDays + ".",
      askTarget, googleLink(targetTitle, askTarget, targetDetails)));
    list.appendChild(row(label(askBy), "Airbnb's last day to ask the guest, day " + askDays,
      "After this, Airbnb can refuse to consider the claim.", askBy, googleLink(askTitle, askBy, askDetails)));
    list.appendChild(row(form.dataset.responseHours + " hours after you ask", "Ask Airbnb to step in, right away",
      "If the guest declines, pays only part, or doesn't answer, escalate then. Airbnb's help center asks for your documentation within " +
      supportDays + " days of the damage: no later than " + label(supportBy) + ", and earlier if the damage happened before checkout.", null, null));
    list.appendChild(row(label(fileBy), "Last day to ask Airbnb to step in, day " + fileDays,
      "The outside limit in Airbnb's Host Damage Protection Terms. Don't plan to use it.", fileBy, googleLink(fileTitle, fileBy, fileDetails)));

    if (download) URL.revokeObjectURL(download);
    download = URL.createObjectURL(new Blob([icsFile([
      { day: askTarget, title: targetTitle, details: targetDetails },
      { day: askBy, title: askTitle, details: askDetails },
      { day: fileBy, title: fileTitle, details: fileDetails }
    ])], { type: "text/calendar" }));
    var button = document.getElementById("deadline-ics");
    button.href = download;
    button.download = "damage-claim-deadlines-" + iso(checkout) + ".ics";
  }

  if (!input.value) input.value = iso(today());
  input.addEventListener("input", render);
  input.addEventListener("change", render);
  form.addEventListener("submit", function (e) { e.preventDefault(); render(); });
  render();
})();
