// IveDue — runs in the Breakout Rooms tool's own page world (apps2.ivey.ca), registered only after
// the user grants access. It reuses the tool's own jQuery code path so bookings still happen only
// when the user clicks a cell themselves. Fixes one tool bug: other days load from 6 AM instead of
// from the current hour.
(function () {
  "use strict";
  if (window.__IVEDUE_ROOMS_MAIN__) return;
  window.__IVEDUE_ROOMS_MAIN__ = true;

  function emit(name) {
    document.dispatchEvent(new CustomEvent("ivedue-rooms:" + name));
  }

  document.addEventListener("ivedue-rooms:load", function (ev) {
    var $ = window.jQuery;
    var detail = ev.detail || {};
    if (!$ || !detail.day) return emit("error");
    $.ajax({
      type: "GET",
      url: "../Provider/SelectRoom",
      data: {
        studentDetailId: $("#hml").val(),
        day: detail.day,
        startHour: detail.startHour,
        startMinute: detail.startMinute,
        dayChange: true
      },
      beforeSend: function (req) {
        req.setRequestHeader("token", $("#token").val());
        req.setRequestHeader("SessionValues", $("#hdnSessionValues").val());
      },
      success: function (result) {
        $("#selectRoom").html(result);
        if (typeof window.triggerAddRoomBooking === "function") {
          $("td.bookableRoom").off().on("click", window.triggerAddRoomBooking);
        }
        emit("loaded");
      },
      error: function () {
        emit("error");
      }
    });
  });

  if (window.jQuery) {
    // Judge the outcome the way the user sees it: the tool shows #errorContainer on failure and hides it
    // on success. (Its response is a JSON string, so comparing raw text is unreliable.)
    window.jQuery(document).ajaxComplete(function (_ev, xhr, opts) {
      if (!/AddRoomBooking/i.test((opts && opts.url) || "")) return;
      setTimeout(function () {
        var box = document.getElementById("errorContainer");
        var failed = (xhr && xhr.status >= 400) || (box && box.style.display !== "none" && box.offsetParent !== null);
        if (!failed) return emit("booked");
        var msg = document.getElementById("errorMsg");
        document.dispatchEvent(
          new CustomEvent("ivedue-rooms:bookfail", { detail: { message: ((msg && msg.textContent) || "").trim().slice(0, 160) } })
        );
      }, 0);
    });
  }
})();
