/* ============================================================
   ARQUIVO NOSTALGIA — admin.js
   Área administrativa pessoal (#/admin), protegida por PIN
   de 4 dígitos definido pelo dono no primeiro acesso.

   Limites honestos (site 100% estático, sem servidor):
   - O PIN protege apenas esta interface, neste navegador.
     Guardamos só hash SHA-256 + salt aleatório no
     localStorage — nunca o PIN, nunca PIN padrão no código.
   - Os links dos vídeos pessoais ficam só neste aparelho/
     navegador (localStorage): não são publicados nem
     sincronizados. Exportar/importar JSON leva a lista
     para outro aparelho.
   - Quem tiver acesso ao aparelho desbloqueado pode ver
     os links. Não guarde link sensível aqui.
   ============================================================ */
(function (global) {
  "use strict";

  var CHAVE_PIN = "arquivo-nostalgia-admin-pin-v1";
  var CHAVE_VIDEOS = "arquivo-nostalgia-admin-videos-v1";
  var CHAVE_SESSAO = "arquivo-nostalgia-admin-desbloqueado";

  /* ---------- funções puras (testáveis em Node) ---------- */

  function escaparHTML(valor) {
    return String(valor == null ? "" : valor)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* Só http/https; qualquer outra coisa (javascript:, data:…) é recusada. */
  function urlValida(texto) {
    if (typeof texto !== "string" || !texto.trim()) return null;
    try {
      var url = new URL(texto.trim());
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
      return url.href;
    } catch (e) { return null; }
  }

  function youtubeIdDe(urlTexto) {
    var valida = urlValida(urlTexto);
    if (!valida) return null;
    var url = new URL(valida);
    var host = url.hostname.replace(/^www\.|^m\./, "");
    var id = null;
    if (host === "youtu.be") {
      id = url.pathname.split("/").filter(Boolean)[0] || null;
    } else if (host === "youtube.com" || host === "youtube-nocookie.com" ||
               host === "music.youtube.com") {
      if (url.pathname === "/watch") id = url.searchParams.get("v");
      else {
        var m = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
        if (m) id = m[1];
      }
    }
    return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
  }

  function vimeoIdDe(urlTexto) {
    var valida = urlValida(urlTexto);
    if (!valida) return null;
    var url = new URL(valida);
    var host = url.hostname.replace(/^www\./, "");
    if (host !== "vimeo.com" && host !== "player.vimeo.com") return null;
    var m = url.pathname.match(/\/(?:video\/)?(\d{5,})(?:[/?#]|$)/);
    return m ? m[1] : null;
  }

  /* Classifica o link para decidir como tocar:
     youtube | vimeo | arquivo (.mp4/.webm) | externo */
  function tipoDeVideo(urlTexto) {
    var valida = urlValida(urlTexto);
    if (!valida) return null;
    if (youtubeIdDe(valida)) return "youtube";
    if (vimeoIdDe(valida)) return "vimeo";
    var caminho = new URL(valida).pathname.toLowerCase();
    if (/\.(mp4|webm)$/.test(caminho)) return "arquivo";
    return "externo";
  }

  function pinValido(pin) { return typeof pin === "string" && /^\d{4}$/.test(pin); }

  /* Normaliza um item importado/editado; null se inválido. */
  function normalizarVideo(item) {
    if (!item || typeof item !== "object") return null;
    var url = urlValida(item.url);
    var titulo = typeof item.titulo === "string" ? item.titulo.trim() : "";
    if (!url || !titulo) return null;
    return {
      id: typeof item.id === "string" && item.id ? item.id : null,
      titulo: titulo.slice(0, 200),
      url: url,
      observacao: typeof item.observacao === "string"
        ? item.observacao.trim().slice(0, 500) : "",
      criado_em: typeof item.criado_em === "string" ? item.criado_em : null
    };
  }

  var api = {
    escaparHTML: escaparHTML, urlValida: urlValida,
    youtubeIdDe: youtubeIdDe, vimeoIdDe: vimeoIdDe,
    tipoDeVideo: tipoDeVideo, pinValido: pinValido,
    normalizarVideo: normalizarVideo
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return; /* Node: só as funções puras */

  global.ArquivoNostalgia = global.ArquivoNostalgia || {};
  global.ArquivoNostalgia.admin = api;

  /* ---------- armazenamento local ---------- */

  function lerJSON(chave, padrao) {
    try {
      var bruto = global.localStorage.getItem(chave);
      return bruto ? JSON.parse(bruto) : padrao;
    } catch (e) { return padrao; }
  }
  function gravarJSON(chave, valor) {
    global.localStorage.setItem(chave, JSON.stringify(valor));
  }
  function lerPin() {
    var pin = lerJSON(CHAVE_PIN, null);
    return pin && pin.salt && pin.hash ? pin : null;
  }
  function lerVideos() {
    var lista = lerJSON(CHAVE_VIDEOS, []);
    if (!Array.isArray(lista)) return [];
    return lista.map(normalizarVideo).filter(Boolean)
      .map(function (v, i) { if (!v.id) v.id = "video-" + i; return v; });
  }
  function gravarVideos(lista) { gravarJSON(CHAVE_VIDEOS, lista); }

  function novoId() {
    return "v" + Date.now().toString(36) +
      Math.random().toString(36).slice(2, 8);
  }

  /* ---------- hash do PIN (SHA-256 + salt) ---------- */

  function hexDe(buffer) {
    return Array.prototype.map.call(new Uint8Array(buffer), function (b) {
      return ("0" + b.toString(16)).slice(-2);
    }).join("");
  }
  function gerarSalt() {
    var bytes = new Uint8Array(16);
    global.crypto.getRandomValues(bytes);
    return hexDe(bytes.buffer);
  }
  function hashDoPin(pin, salt) {
    if (!global.crypto || !global.crypto.subtle) {
      return Promise.reject(new Error("sem-crypto"));
    }
    var dados = new TextEncoder().encode(salt + ":" + pin);
    return global.crypto.subtle.digest("SHA-256", dados).then(hexDe);
  }
  function definirPin(pin) {
    var salt = gerarSalt();
    return hashDoPin(pin, salt).then(function (hash) {
      gravarJSON(CHAVE_PIN, {
        salt: salt, hash: hash, criado_em: new Date().toISOString()
      });
    });
  }
  function conferirPin(pin) {
    var salvo = lerPin();
    if (!salvo) return Promise.resolve(false);
    return hashDoPin(pin, salvo.salt).then(function (hash) {
      return hash === salvo.hash;
    });
  }

  /* ---------- estado da tela ---------- */

  var AVISO =
    '<div class="admin-aviso" role="note">' +
    "<strong>Como esta área funciona (leia):</strong> este é um site estático, " +
    "sem servidor. O PIN de 4 dígitos protege <em>só esta interface, neste " +
    "navegador</em> — não é uma senha de conta. Os links dos seus vídeos ficam " +
    "salvos <em>só neste aparelho/navegador</em> (localStorage): não são " +
    "publicados no site nem sincronizados com outros aparelhos (use " +
    "exportar/importar para levar a lista). Quem tiver acesso ao seu aparelho " +
    "desbloqueado pode ver os links, então <strong>não guarde link " +
    "sensível aqui</strong>.</div>";

  var estado = {
    modo: "carregando", /* criar | confirmar | desbloquear |
                           trocar-atual | trocar-novo | trocar-confirmar | painel */
    digitado: "",
    pinTemporario: "",
    editandoId: null,
    mensagem: "",
    erro: ""
  };

  function desbloqueado() {
    try { return global.sessionStorage.getItem(CHAVE_SESSAO) === "1"; }
    catch (e) { return false; }
  }
  function marcarDesbloqueado(sim) {
    try {
      if (sim) global.sessionStorage.setItem(CHAVE_SESSAO, "1");
      else global.sessionStorage.removeItem(CHAVE_SESSAO);
    } catch (e) { /* sessão só em memória neste caso */ }
  }

  function raiz() { return document.getElementById("admin-conteudo"); }

  var TITULOS_PIN = {
    "criar": ["Criar seu PIN", "Primeiro acesso neste navegador: escolha um PIN de 4 dígitos. Ele não sai deste aparelho."],
    "confirmar": ["Confirme o PIN", "Digite o mesmo PIN de novo para confirmar."],
    "desbloquear": ["Área administrativa", "Digite seu PIN de 4 dígitos."],
    "trocar-atual": ["Trocar PIN", "Digite o PIN atual."],
    "trocar-novo": ["Trocar PIN", "Digite o novo PIN de 4 dígitos."],
    "trocar-confirmar": ["Trocar PIN", "Confirme o novo PIN."]
  };

  function telaPinHTML() {
    var textos = TITULOS_PIN[estado.modo] || TITULOS_PIN.desbloquear;
    var pontos = "";
    for (var i = 0; i < 4; i++) {
      pontos += '<span class="pin-ponto' +
        (i < estado.digitado.length ? " pin-ponto-cheio" : "") +
        '" aria-hidden="true"></span>';
    }
    var teclas = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "limpar", "0", "apagar"];
    var teclado = teclas.map(function (tecla) {
      if (tecla === "limpar") {
        return '<button type="button" class="pin-tecla pin-tecla-acao" ' +
          'data-pin-acao="limpar" aria-label="Limpar PIN digitado">C</button>';
      }
      if (tecla === "apagar") {
        return '<button type="button" class="pin-tecla pin-tecla-acao" ' +
          'data-pin-acao="apagar" aria-label="Apagar último dígito">⌫</button>';
      }
      return '<button type="button" class="pin-tecla" data-pin-digito="' + tecla +
        '" aria-label="Dígito ' + tecla + '">' + tecla + "</button>";
    }).join("");

    return '<section class="admin-box" aria-labelledby="admin-titulo">' +
      '<h1 id="admin-titulo" tabindex="-1">' + escaparHTML(textos[0]) + "</h1>" +
      '<p class="admin-sub">' + escaparHTML(textos[1]) + "</p>" +
      (estado.erro
        ? '<p class="admin-erro" role="alert">' + escaparHTML(estado.erro) + "</p>" : "") +
      (estado.mensagem
        ? '<p class="admin-ok" role="status">' + escaparHTML(estado.mensagem) + "</p>" : "") +
      '<div class="pin-pontos" role="img" aria-label="' +
        estado.digitado.length + ' de 4 dígitos digitados">' + pontos + "</div>" +
      '<div class="pin-teclado" role="group" aria-label="Teclado numérico do PIN">' +
        teclado + "</div>" +
      '<p class="admin-ajuda">Também funciona com o teclado físico. ' +
      "O envio é automático no 4º dígito.</p>" +
      AVISO +
      '<p><a class="btn btn-ghost" href="#/">← Voltar ao catálogo</a></p>' +
      "</section>";
  }

  /* ---------- painel: CRUD de vídeos pessoais ---------- */

  function videoHTML(video) {
    var tipo = tipoDeVideo(video.url);
    var acao;
    if (tipo === "youtube" || tipo === "vimeo" || tipo === "arquivo") {
      acao = '<button type="button" class="btn btn-play-admin" ' +
        'data-admin-play="' + escaparHTML(video.id) + '" ' +
        'aria-label="Assistir aqui: ' + escaparHTML(video.titulo) + '">▶ Assistir aqui</button>';
    } else {
      acao = '<a class="btn" href="' + escaparHTML(video.url) + '" target="_blank" ' +
        'rel="noopener noreferrer" aria-label="Abrir link em nova aba: ' +
        escaparHTML(video.titulo) + '">↗ Abrir link</a>';
    }
    return '<li class="admin-video" data-video-id="' + escaparHTML(video.id) + '">' +
      '<div class="admin-video-info">' +
        '<p class="admin-video-titulo">' + escaparHTML(video.titulo) + "</p>" +
        (video.observacao
          ? '<p class="admin-video-obs">' + escaparHTML(video.observacao) + "</p>" : "") +
        '<p class="admin-video-url">' + escaparHTML(video.url) + "</p>" +
      "</div>" +
      '<div class="admin-video-acoes">' + acao +
        '<button type="button" class="btn btn-ghost" data-admin-editar="' +
          escaparHTML(video.id) + '" aria-label="Editar: ' +
          escaparHTML(video.titulo) + '">Editar</button>' +
        '<button type="button" class="btn btn-ghost btn-perigo" data-admin-excluir="' +
          escaparHTML(video.id) + '" aria-label="Excluir: ' +
          escaparHTML(video.titulo) + '">Excluir</button>' +
      "</div>" +
      '<div class="admin-player" hidden></div>' +
      "</li>";
  }

  function painelHTML() {
    var videos = lerVideos();
    var editando = estado.editandoId
      ? videos.filter(function (v) { return v.id === estado.editandoId; })[0]
      : null;
    return '<section class="admin-box admin-painel" aria-labelledby="admin-titulo">' +
      '<div class="admin-painel-topo">' +
        '<h1 id="admin-titulo" tabindex="-1">Meus vídeos pessoais</h1>' +
        '<button type="button" class="btn btn-ghost" data-admin-acao="sair" ' +
          'aria-label="Sair e bloquear a área administrativa">🔒 Sair / bloquear</button>' +
      "</div>" +
      (estado.erro
        ? '<p class="admin-erro" role="alert">' + escaparHTML(estado.erro) + "</p>" : "") +
      (estado.mensagem
        ? '<p class="admin-ok" role="status">' + escaparHTML(estado.mensagem) + "</p>" : "") +

      '<form id="admin-form-video" class="admin-form">' +
        "<h2>" + (editando ? "Editar vídeo" : "Adicionar vídeo") + "</h2>" +
        '<label for="admin-campo-titulo">Título</label>' +
        '<input id="admin-campo-titulo" name="titulo" type="text" required ' +
          'maxlength="200" autocomplete="off" placeholder="Ex.: Aniversário da família" ' +
          'value="' + escaparHTML(editando ? editando.titulo : "") + '">' +
        '<label for="admin-campo-url">Link do vídeo</label>' +
        '<input id="admin-campo-url" name="url" type="url" required ' +
          'inputmode="url" autocomplete="off" ' +
          'placeholder="YouTube, Vimeo, .mp4/.webm ou outro link https" ' +
          'value="' + escaparHTML(editando ? editando.url : "") + '">' +
        '<label for="admin-campo-obs">Observação (opcional)</label>' +
        '<input id="admin-campo-obs" name="observacao" type="text" ' +
          'maxlength="500" autocomplete="off" placeholder="Ex.: gravado no meu celular" ' +
          'value="' + escaparHTML(editando ? editando.observacao : "") + '">' +
        '<div class="admin-form-acoes">' +
          '<button type="submit" class="btn">' +
            (editando ? "Salvar alterações" : "Adicionar vídeo") + "</button>" +
          (editando
            ? '<button type="button" class="btn btn-ghost" data-admin-acao="cancelar-edicao">Cancelar edição</button>'
            : "") +
        "</div>" +
      "</form>" +

      "<h2>Vídeos salvos neste aparelho (" + videos.length + ")</h2>" +
      (videos.length
        ? '<ul class="admin-lista">' + videos.map(videoHTML).join("") + "</ul>"
        : '<p class="empty-state">Nenhum vídeo salvo ainda. Cole o link de um ' +
          "vídeo seu (YouTube não listado, Vimeo, arquivo .mp4…) no formulário acima.</p>") +

      '<div class="admin-ferramentas">' +
        "<h2>Levar para outro aparelho</h2>" +
        '<div class="admin-form-acoes">' +
          '<button type="button" class="btn btn-ghost" data-admin-acao="exportar" ' +
            'aria-label="Exportar lista de vídeos em JSON">⬇ Exportar JSON</button>' +
          '<label class="btn btn-ghost admin-importar-rotulo" for="admin-campo-importar">⬆ Importar JSON</label>' +
          '<input id="admin-campo-importar" type="file" accept="application/json,.json" ' +
            'class="sr-only" aria-label="Importar lista de vídeos de um arquivo JSON">' +
        "</div>" +
        "<h2>Segurança</h2>" +
        '<div class="admin-form-acoes">' +
          '<button type="button" class="btn btn-ghost" data-admin-acao="trocar-pin">Trocar PIN</button>' +
          '<button type="button" class="btn btn-ghost btn-perigo" data-admin-acao="redefinir">' +
            "Redefinir tudo (apagar PIN e links)</button>" +
        "</div>" +
      "</div>" +
      AVISO +
      '<p><a class="btn btn-ghost" href="#/">← Voltar ao catálogo</a></p>' +
      "</section>";
  }

  function renderizar(focarTitulo) {
    var alvo = raiz();
    if (!alvo) return;
    alvo.innerHTML = estado.modo === "painel" ? painelHTML() : telaPinHTML();
    ligarEventosPainel();
    if (focarTitulo) {
      var titulo = document.getElementById("admin-titulo");
      if (titulo) titulo.focus({ preventScroll: true });
    }
  }

  function irPara(modo, mensagem) {
    estado.modo = modo;
    estado.digitado = "";
    estado.mensagem = mensagem || "";
    renderizar(true);
  }

  /* ---------- fluxo do PIN ---------- */

  function falharPin(texto) {
    estado.digitado = "";
    estado.erro = texto;
    renderizar(false);
  }

  function submeterPin(pin) {
    estado.erro = "";
    var modo = estado.modo;

    if (modo === "criar") {
      estado.pinTemporario = pin;
      irPara("confirmar");
      return;
    }
    if (modo === "confirmar") {
      if (pin !== estado.pinTemporario) {
        estado.pinTemporario = "";
        estado.modo = "criar";
        falharPin("Os PINs não conferem. Escolha o PIN de novo.");
        return;
      }
      definirPin(pin).then(function () {
        estado.pinTemporario = "";
        marcarDesbloqueado(true);
        irPara("painel", "PIN criado. Área administrativa desbloqueada neste navegador.");
      }).catch(erroCrypto);
      return;
    }
    if (modo === "desbloquear") {
      conferirPin(pin).then(function (ok) {
        if (!ok) { falharPin("PIN incorreto. Tente de novo."); return; }
        marcarDesbloqueado(true);
        irPara("painel");
      }).catch(erroCrypto);
      return;
    }
    if (modo === "trocar-atual") {
      conferirPin(pin).then(function (ok) {
        if (!ok) { falharPin("PIN atual incorreto."); return; }
        irPara("trocar-novo");
      }).catch(erroCrypto);
      return;
    }
    if (modo === "trocar-novo") {
      estado.pinTemporario = pin;
      irPara("trocar-confirmar");
      return;
    }
    if (modo === "trocar-confirmar") {
      if (pin !== estado.pinTemporario) {
        estado.pinTemporario = "";
        estado.modo = "trocar-novo";
        falharPin("Os PINs não conferem. Digite o novo PIN de novo.");
        return;
      }
      definirPin(pin).then(function () {
        estado.pinTemporario = "";
        irPara("painel", "PIN trocado.");
      }).catch(erroCrypto);
    }
  }

  function erroCrypto() {
    falharPin("Este navegador não liberou a criptografia necessária " +
      "(crypto.subtle). Abra o site em HTTPS ou em localhost e tente de novo.");
  }

  function digitar(digito) {
    if (estado.modo === "painel" || estado.digitado.length >= 4) return;
    estado.digitado += digito;
    estado.erro = "";
    if (estado.digitado.length === 4) {
      var pin = estado.digitado;
      renderizar(false);
      submeterPin(pin);
    } else {
      renderizar(false);
    }
  }

  /* ---------- ações do painel ---------- */

  function fecharPlayers(exceto) {
    document.querySelectorAll(".admin-player").forEach(function (caixa) {
      if (caixa === exceto) return;
      caixa.innerHTML = "";
      caixa.hidden = true;
    });
    document.querySelectorAll("[data-admin-play]").forEach(function (botao) {
      botao.hidden = false;
    });
  }

  function tocarVideo(video, item) {
    var caixa = item.querySelector(".admin-player");
    var botao = item.querySelector("[data-admin-play]");
    fecharPlayers(caixa);
    caixa.innerHTML = "";
    var tipo = tipoDeVideo(video.url);

    if (tipo === "youtube") {
      var iframeYt = document.createElement("iframe");
      iframeYt.src = "https://www.youtube-nocookie.com/embed/" +
        encodeURIComponent(youtubeIdDe(video.url)) + "?autoplay=1&rel=0";
      iframeYt.title = video.titulo;
      iframeYt.loading = "lazy";
      iframeYt.referrerPolicy = "strict-origin-when-cross-origin";
      iframeYt.allow = "accelerometer; autoplay; clipboard-write; " +
        "encrypted-media; gyroscope; picture-in-picture; web-share";
      iframeYt.allowFullscreen = true;
      caixa.appendChild(iframeYt);
    } else if (tipo === "vimeo") {
      var iframeVm = document.createElement("iframe");
      iframeVm.src = "https://player.vimeo.com/video/" +
        encodeURIComponent(vimeoIdDe(video.url)) + "?autoplay=1";
      iframeVm.title = video.titulo;
      iframeVm.loading = "lazy";
      iframeVm.referrerPolicy = "strict-origin-when-cross-origin";
      iframeVm.allow = "autoplay; fullscreen; picture-in-picture";
      iframeVm.allowFullscreen = true;
      caixa.appendChild(iframeVm);
    } else if (tipo === "arquivo") {
      var elemento = document.createElement("video");
      elemento.src = video.url;
      elemento.controls = true;
      elemento.autoplay = true;
      elemento.playsInline = true;
      elemento.preload = "metadata";
      elemento.setAttribute("aria-label", video.titulo);
      caixa.appendChild(elemento);
    } else {
      return;
    }
    caixa.hidden = false;
    if (botao) botao.hidden = true;
  }

  function exportarJSON() {
    var dados = {
      app: "arquivo-nostalgia-admin",
      versao: 1,
      exportado_em: new Date().toISOString(),
      videos: lerVideos()
    };
    var blob = new Blob([JSON.stringify(dados, null, 2)],
      { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = "arquivo-nostalgia-meus-videos.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    estado.mensagem = "Lista exportada (" + dados.videos.length + " vídeo(s)).";
    estado.erro = "";
    renderizar(false);
  }

  function importarJSON(arquivo) {
    arquivo.text().then(function (texto) {
      var dados = JSON.parse(texto);
      var itens = Array.isArray(dados) ? dados
        : (dados && Array.isArray(dados.videos) ? dados.videos : null);
      if (!itens) throw new Error("formato");
      var atuais = lerVideos();
      var urls = {};
      atuais.forEach(function (v) { urls[v.url] = true; });
      var adicionados = 0, ignorados = 0;
      itens.forEach(function (item) {
        var video = normalizarVideo(item);
        if (!video || urls[video.url]) { ignorados++; return; }
        video.id = novoId();
        if (!video.criado_em) video.criado_em = new Date().toISOString();
        atuais.push(video);
        urls[video.url] = true;
        adicionados++;
      });
      gravarVideos(atuais);
      estado.erro = "";
      estado.mensagem = "Importação concluída: " + adicionados +
        " vídeo(s) adicionado(s), " + ignorados + " ignorado(s) " +
        "(duplicado ou inválido).";
      renderizar(false);
    }).catch(function () {
      estado.mensagem = "";
      estado.erro = "Não consegui importar: o arquivo não é um JSON válido " +
        "exportado por esta área.";
      renderizar(false);
    });
  }

  function ligarEventosPainel() {
    var alvo = raiz();
    if (!alvo || alvo.dataset.adminLigado) return;
    alvo.dataset.adminLigado = "1";

    alvo.addEventListener("click", function (evento) {
      var digito = evento.target.closest
        ? evento.target.closest("[data-pin-digito]") : null;
      if (digito) { digitar(digito.getAttribute("data-pin-digito")); return; }

      var acaoPin = evento.target.closest
        ? evento.target.closest("[data-pin-acao]") : null;
      if (acaoPin) {
        if (acaoPin.getAttribute("data-pin-acao") === "limpar") estado.digitado = "";
        else estado.digitado = estado.digitado.slice(0, -1);
        renderizar(false);
        return;
      }

      var play = evento.target.closest
        ? evento.target.closest("[data-admin-play]") : null;
      if (play) {
        var idPlay = play.getAttribute("data-admin-play");
        var video = lerVideos().filter(function (v) { return v.id === idPlay; })[0];
        var item = play.closest(".admin-video");
        if (video && item) tocarVideo(video, item);
        return;
      }

      var editar = evento.target.closest
        ? evento.target.closest("[data-admin-editar]") : null;
      if (editar) {
        estado.editandoId = editar.getAttribute("data-admin-editar");
        estado.erro = ""; estado.mensagem = "";
        renderizar(false);
        var campo = document.getElementById("admin-campo-titulo");
        if (campo) campo.focus();
        return;
      }

      var excluir = evento.target.closest
        ? evento.target.closest("[data-admin-excluir]") : null;
      if (excluir) {
        var idExcluir = excluir.getAttribute("data-admin-excluir");
        var alvoExcluir = lerVideos()
          .filter(function (v) { return v.id === idExcluir; })[0];
        if (!alvoExcluir) return;
        if (!global.confirm('Excluir "' + alvoExcluir.titulo +
            '" da lista deste aparelho?')) return;
        gravarVideos(lerVideos().filter(function (v) { return v.id !== idExcluir; }));
        if (estado.editandoId === idExcluir) estado.editandoId = null;
        estado.erro = "";
        estado.mensagem = "Vídeo excluído deste aparelho.";
        renderizar(false);
        return;
      }

      var acao = evento.target.closest
        ? evento.target.closest("[data-admin-acao]") : null;
      if (!acao) return;
      var nome = acao.getAttribute("data-admin-acao");

      if (nome === "sair") {
        marcarDesbloqueado(false);
        estado.editandoId = null;
        irPara(lerPin() ? "desbloquear" : "criar",
          "Área administrativa bloqueada.");
      } else if (nome === "cancelar-edicao") {
        estado.editandoId = null;
        renderizar(false);
      } else if (nome === "exportar") {
        exportarJSON();
      } else if (nome === "trocar-pin") {
        estado.erro = "";
        irPara("trocar-atual");
      } else if (nome === "redefinir") {
        if (!global.confirm("Redefinir tudo? Isso apaga o PIN e TODOS os " +
            "links salvos neste aparelho. Não dá para desfazer.")) return;
        try {
          global.localStorage.removeItem(CHAVE_PIN);
          global.localStorage.removeItem(CHAVE_VIDEOS);
        } catch (e) { /* segue para a tela de criação */ }
        marcarDesbloqueado(false);
        estado.editandoId = null;
        irPara("criar", "Tudo apagado neste aparelho. Crie um novo PIN.");
      }
    });

    alvo.addEventListener("submit", function (evento) {
      if (evento.target.id !== "admin-form-video") return;
      evento.preventDefault();
      var titulo = document.getElementById("admin-campo-titulo").value.trim();
      var urlBruta = document.getElementById("admin-campo-url").value;
      var observacao = document.getElementById("admin-campo-obs").value.trim();
      var url = urlValida(urlBruta);
      if (!titulo) {
        estado.erro = "Dê um título ao vídeo.";
        renderizar(false);
        return;
      }
      if (!url) {
        estado.erro = "Link inválido: cole um endereço http:// ou https:// completo.";
        renderizar(false);
        return;
      }
      var videos = lerVideos();
      if (estado.editandoId) {
        videos = videos.map(function (v) {
          return v.id === estado.editandoId
            ? { id: v.id, titulo: titulo, url: url,
                observacao: observacao, criado_em: v.criado_em }
            : v;
        });
        estado.mensagem = "Vídeo atualizado.";
        estado.editandoId = null;
      } else {
        videos.unshift({
          id: novoId(), titulo: titulo, url: url, observacao: observacao,
          criado_em: new Date().toISOString()
        });
        estado.mensagem = "Vídeo adicionado à lista deste aparelho.";
      }
      gravarVideos(videos);
      estado.erro = "";
      renderizar(false);
    });

    alvo.addEventListener("change", function (evento) {
      if (evento.target.id === "admin-campo-importar" &&
          evento.target.files && evento.target.files[0]) {
        importarJSON(evento.target.files[0]);
        evento.target.value = "";
      }
    });

    /* Teclado físico na tela de PIN (só quando o admin está visível). */
    document.addEventListener("keydown", function (evento) {
      var visao = document.getElementById("view-admin");
      if (!visao || visao.hidden || estado.modo === "painel") return;
      if (/^\d$/.test(evento.key)) { evento.preventDefault(); digitar(evento.key); }
      else if (evento.key === "Backspace") {
        evento.preventDefault();
        estado.digitado = estado.digitado.slice(0, -1);
        renderizar(false);
      } else if (evento.key === "Escape") {
        estado.digitado = "";
        renderizar(false);
      }
    });
  }

  /* Chamado pelo roteador (app.js) ao abrir #/admin. */
  api.mostrar = function () {
    estado.erro = "";
    estado.mensagem = "";
    estado.digitado = "";
    estado.pinTemporario = "";
    if (!lerPin()) estado.modo = "criar";
    else estado.modo = desbloqueado() ? "painel" : "desbloquear";
    renderizar(true);
  };
})(typeof window !== "undefined" ? window : this);
