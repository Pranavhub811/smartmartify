
/* =========================================
   SMARTMART AI — FLOATING CHAT WIDGET
   File: frontend/js/ai-widget.js
========================================= */

(() => {
    "use strict";

    // Prevent duplicate widget initialization.
    if (window.__SMARTMART_AI_INITIALIZED__) {
        return;
    }

    window.__SMARTMART_AI_INITIALIZED__ = true;

    // -----------------------------------------
    // CONFIGURATION
    // -----------------------------------------

    const API_URL = "/api/ai/chat";

    const scriptElement = document.currentScript;

    if (!scriptElement || !scriptElement.src) {
        console.error(
            "SmartMart AI: Unable to determine the widget script location."
        );
        return;
    }

    const scriptURL = new URL(scriptElement.src);

    const HTML_URL = new URL(
        "../html/ai-widget.html",
        scriptURL
    ).href;

    const CSS_URL = new URL(
        "../css/ai-widget.css",
        scriptURL
    ).href;


    // -----------------------------------------
    // LOAD WIDGET CSS
    // -----------------------------------------

    function loadCSS() {
        const existingLink = document.querySelector(
            'link[data-smartmart-ai-css]'
        );

        if (existingLink) {
            return;
        }

        const link = document.createElement("link");

        link.rel = "stylesheet";
        link.href = CSS_URL;
        link.dataset.smartmartAiCss = "true";

        document.head.appendChild(link);
    }


    // -----------------------------------------
    // LOAD WIDGET HTML
    // -----------------------------------------

    async function loadWidget() {
        try {
            loadCSS();

            const response = await fetch(HTML_URL, {
                method: "GET",
                credentials: "same-origin"
            });

            if (!response.ok) {
                throw new Error(
                    `Widget HTML loading failed: ${response.status}`
                );
            }

            const html = await response.text();

            const template = document.createElement("template");
            template.innerHTML = html;

            const widget = template.content.querySelector(
                "#smai-root"
            );

            if (!widget) {
                throw new Error(
                    "The smai-root element was not found in ai-widget.html."
                );
            }

            // Avoid inserting a second widget.
            if (document.getElementById("smai-root")) {
                return;
            }

            document.body.appendChild(widget);

            initializeWidget();

        } catch (error) {
            console.error(
                "SmartMart AI widget initialization failed:",
                error
            );

            window.__SMARTMART_AI_INITIALIZED__ = false;
        }
    }


    // -----------------------------------------
    // INITIALIZE WIDGET
    // -----------------------------------------

    function initializeWidget() {
        const panel = document.getElementById("smai-panel");
        const launcher = document.getElementById("smai-launcher");

        const closeButton = document.getElementById("smai-close");
        const minimizeButton = document.getElementById("smai-minimize");

        const form = document.getElementById("smai-form");
        const input = document.getElementById("smai-input");
        const sendButton = document.getElementById("smai-send");

        const messages = document.getElementById("smai-messages");
        const suggestions = document.getElementById(
            "smai-suggestions"
        );

        if (
            !panel ||
            !launcher ||
            !form ||
            !input ||
            !messages
        ) {
            console.error(
                "SmartMart AI: Required widget elements are missing."
            );
            return;
        }

        let isSending = false;


        // -------------------------------------
        // OPEN CHAT
        // -------------------------------------

        function openChat() {
            panel.classList.add("smai-panel--open");

            panel.setAttribute("aria-hidden", "false");

            launcher.setAttribute("aria-expanded", "true");

            setTimeout(() => {
                input.focus();
            }, 150);
        }


        // -------------------------------------
        // CLOSE CHAT
        // -------------------------------------

        function closeChat() {
            panel.classList.remove("smai-panel--open");

            panel.setAttribute("aria-hidden", "true");

            launcher.setAttribute("aria-expanded", "false");

            launcher.focus();
        }


        // -------------------------------------
        // TOGGLE CHAT
        // -------------------------------------

        function toggleChat() {
            const isOpen = panel.classList.contains(
                "smai-panel--open"
            );

            if (isOpen) {
                closeChat();
            } else {
                openChat();
            }
        }


        // -------------------------------------
        // DISPLAY MESSAGE
        // -------------------------------------

        function addMessage(text, sender = "assistant") {
            const message = document.createElement("div");

            message.className =
                sender === "user"
                    ? "smai-message smai-message--user"
                    : "smai-message smai-message--assistant";

            const bubble = document.createElement("div");

            bubble.className = "smai-message-bubble";

            // textContent prevents HTML/script injection.
            bubble.textContent = String(text);

            message.appendChild(bubble);

            messages.appendChild(message);

            messages.scrollTop = messages.scrollHeight;

            return message;
        }


        // -------------------------------------
        // LOADING INDICATOR
        // -------------------------------------

        function showLoading() {
            const message = document.createElement("div");

            message.className =
                "smai-message smai-message--assistant";

            message.id = "smai-loading-message";

            const bubble = document.createElement("div");

            bubble.className = "smai-message-bubble";

            bubble.textContent = "SmartMart AI is thinking...";

            message.appendChild(bubble);

            messages.appendChild(message);

            messages.scrollTop = messages.scrollHeight;

            return message;
        }


        // -------------------------------------
        // GET AI RESPONSE
        // -------------------------------------

        async function getAIResponse(userMessage) {
            const response = await fetch(API_URL, {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                credentials: "same-origin",

                body: JSON.stringify({
                    message: userMessage
                })
            });

            let data;

            try {
                data = await response.json();
            } catch {
                throw new Error(
                    "The server returned an invalid response."
                );
            }

            if (!response.ok) {
                throw new Error(
                    data.detail ||
                    data.message ||
                    `Server error: ${response.status}`
                );
            }

            // Supports common response field names.
            const answer =
                data.answer ??
                data.reply ??
                data.response ??
                data.message;

            if (typeof answer !== "string" || !answer.trim()) {
                throw new Error(
                    "The server did not return an AI answer."
                );
            }

            return answer;
        }


        // -------------------------------------
        // SEND MESSAGE
        // -------------------------------------

        async function sendMessage(messageText) {
            const userMessage = messageText.trim();

            if (!userMessage || isSending) {
                return;
            }

            isSending = true;

            if (sendButton) {
                sendButton.disabled = true;
            }

            if (suggestions) {
                suggestions.style.display = "none";
            }

            addMessage(userMessage, "user");

            input.value = "";

            const loadingMessage = showLoading();

            try {
                const answer = await getAIResponse(userMessage);

                loadingMessage.remove();

                addMessage(answer, "assistant");

            } catch (error) {
                loadingMessage.remove();

                console.error(
                    "SmartMart AI request failed:",
                    error
                );

                addMessage(
                    "I couldn't process your request right now. " +
                    "Please check your connection and try again.\n\n" +
                    "Technical detail: " + error.message,
                    "assistant"
                );

            } finally {
                isSending = false;

                if (sendButton) {
                    sendButton.disabled = false;
                }

                input.focus();
            }
        }


        // -------------------------------------
        // EVENT LISTENERS
        // -------------------------------------

        launcher.addEventListener("click", toggleChat);

        if (closeButton) {
            closeButton.addEventListener("click", closeChat);
        }

        if (minimizeButton) {
            minimizeButton.addEventListener("click", closeChat);
        }


        // Form submission.
        form.addEventListener("submit", (event) => {
            event.preventDefault();

            sendMessage(input.value);
        });


        // Enter sends the message.
        // Shift + Enter creates a new line.
        input.addEventListener("keydown", (event) => {
            if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.isComposing
            ) {
                event.preventDefault();

                form.requestSubmit();
            }
        });


        // Suggested question buttons.
        if (suggestions) {
            suggestions.addEventListener("click", (event) => {
                const button = event.target.closest(
                    "button[data-prompt]"
                );

                if (!button) {
                    return;
                }

                const prompt = button.dataset.prompt;

                if (prompt) {
                    openChat();
                    sendMessage(prompt);
                }
            });
        }


        // Escape closes the chat when open.
        document.addEventListener("keydown", (event) => {
            if (
                event.key === "Escape" &&
                panel.classList.contains("smai-panel--open")
            ) {
                closeChat();
            }
        });

        console.log("SmartMart AI widget initialized successfully.");
    }


    // -----------------------------------------
    // START WIDGET AFTER PAGE LOAD
    // -----------------------------------------

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            loadWidget,
            { once: true }
        );
    } else {
        loadWidget();
    }

})();
(() => {
  const DATASET_KEY = "profitpro_dashboard_dataset_v1";

  function formatCurrency(value) {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(Number(value) || 0);
  }

  function getDataset() {
    try {
      return JSON.parse(localStorage.getItem(DATASET_KEY) || "null");
    } catch (_) {
      return null;
    }
  }

  function answerQuestion(question) {
    const data = getDataset();
    if (!data?.kpis) {
      return "Upload a dataset from the Dashboard first. I will then summarize sales, profit, inventory, and product performance.";
    }

    const query = question.toLowerCase();
    const products = Array.isArray(data.products) ? data.products : [];
    const lowStock = products.filter((product) => product.status === "Low Stock");
    const topProducts = [...products].sort((a, b) => (b.profit || 0) - (a.profit || 0)).slice(0, 3);

    if (/restock|low stock|inventory/.test(query)) {
      return lowStock.length
        ? `${lowStock.length} SKU(s) need attention. Start with ${lowStock.slice(0, 3).map((product) => product.name).join(", ")}.`
        : "Inventory looks healthy: no products are currently flagged as low stock.";
    }

    if (/profit|profitable|best product|top product/.test(query)) {
      return topProducts.length
        ? `Top profit contributors: ${topProducts.map((product) => `${product.name} (${formatCurrency(product.profit)})`).join(", ")}.`
        : "No product-profit data is available yet.";
    }

    if (/sales|revenue|order/.test(query)) {
      return `The active dataset contains ${new Intl.NumberFormat("en-IN").format(data.kpis.orders || 0)} orders, ${formatCurrency(data.kpis.revenue)} in revenue, and ${new Intl.NumberFormat("en-IN").format(data.kpis.qtySold || 0)} units sold.`;
    }

    return `Business summary: ${formatCurrency(data.kpis.revenue)} revenue, ${formatCurrency(data.kpis.profit)} profit, and ${new Intl.NumberFormat("en-IN").format(data.kpis.qtySold || 0)} units sold. ${lowStock.length ? `${lowStock.length} SKU(s) need restock review.` : "No low-stock items are currently flagged."}`;
  }

  function appendMessage(container, text, role) {
    const message = document.createElement("div");
    message.className = `smai-message smai-message--${role}`;
    const bubble = document.createElement("div");
    bubble.className = "smai-message-bubble";
    bubble.textContent = text;
    message.appendChild(bubble);
    container.appendChild(message);
    container.scrollTop = container.scrollHeight;
  }

  function bindWidget(root) {
    const panel = root.querySelector("#smai-panel");
    const launcher = root.querySelector("#smai-launcher");
    const closeButton = root.querySelector("#smai-close");
    const minimizeButton = root.querySelector("#smai-minimize");
    const form = root.querySelector("#smai-form");
    const input = root.querySelector("#smai-input");
    const messages = root.querySelector("#smai-messages");
    const suggestions = root.querySelectorAll("[data-prompt]");

    const setOpen = (open) => {
      panel.classList.toggle("smai-panel--open", open);
      panel.setAttribute("aria-hidden", String(!open));
      launcher.setAttribute("aria-expanded", String(open));
      if (open) input.focus();
    };

    const send = (text) => {
      const question = text.trim();
      if (!question) return;
      appendMessage(messages, question, "user");
      input.value = "";
      window.setTimeout(() => appendMessage(messages, answerQuestion(question), "assistant"), 180);
    };

    launcher.addEventListener("click", () => setOpen(true));
    closeButton.addEventListener("click", () => setOpen(false));
    minimizeButton.addEventListener("click", () => setOpen(false));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      send(input.value);
    });
    suggestions.forEach((button) => button.addEventListener("click", () => send(button.dataset.prompt || "")));
  }

  async function mountWidget() {
    if (document.getElementById("smai-root")) {
      bindWidget(document.getElementById("smai-root"));
      return;
    }

    try {
      const response = await fetch("ai-widget.html");
      if (!response.ok) throw new Error("Widget markup could not be loaded.");
      const markup = await response.text();
      const documentFragment = new DOMParser().parseFromString(markup, "text/html");
      const root = documentFragment.getElementById("smai-root");
      if (!root) throw new Error("Widget root is missing.");
      document.body.appendChild(root);
      bindWidget(root);
    } catch (error) {
      console.warn("SmartMart AI widget was not loaded:", error);
    }
  }

  mountWidget();
})();
