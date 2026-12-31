/* ============================================================
   ARQUIVO NOSTALGIA — app.js
   Inicialização, estado, eventos e roteamento por hash:
     #/                → catálogo
     #/desenho/<id>    → página individual do desenho
   ============================================================ */
(function () {
  "use strict";

  var catalog = window.ArquivoNostalgia.catalog;
  var search = window.ArquivoNostalgia.search;

  var estado = {
    desenhosBase: [],
    desenhos: [],
    termo: "",
    decada: "",
    pais: "",
    disponibilidade: "",
    ordenacao: "titulo"
  };

  var el = {};
  [
    "view-home", "view-desenho", "view-admin", "detalhe-conteudo",
    "campo-busca", "btn-limpar-busca", "form-busca",
    "filtro-decada", "filtro-pais", "filtro-disponibilidade",
    "ordenacao", "btn-limpar-filtros",
    "grid-destaques", "grid-catalogo", "sem-resultados",
    "resultado-status", "erro-carregamento", "catalogo-subtitulo",
    "contador-desenhos", "contador-temporadas", "contador-episodios"
  ].forEach(function (id) { el[id] = document.getElementById(id); });

  /* ---------- renderização da home ---------- */

  function filtrosAtivos() {
    return Boolean(estado.termo || estado.decada || estado.pais || estado.disponibilidade);
  }

  function renderizarHome() {
    var resultados = search.filtrar(estado.desenhos, estado);
    var destaques = estado.desenhos.filter(function (d) { return d.destaque; });

    el["grid-destaques"].innerHTML = destaques.length
      ? search.ordenar(destaques, "titulo").map(catalog.cardHTML).join("")
      : '<p class="empty-state">Nenhum destaque definido ainda.</p>';

    el["grid-catalogo"].innerHTML = resultados.map(catalog.cardHTML).join("");
    el["sem-resultados"].hidden = resultados.length > 0;

    el["catalogo-subtitulo"].textContent = filtrosAtivos()
      ? "Resultados para os critérios escolhidos."
      : "Todos os desenhos catalogados.";

    el["resultado-status"].textContent =
      resultados.length + (resultados.length === 1 ? " desenho encontrado" : " desenhos encontrados") +
      (filtrosAtivos() ? " (de " + estado.desenhos.length + " no catálogo)" : "") + ".";
  }

  function renderizarContadores() {
    el["contador-desenhos"].textContent = estado.desenhos.length;
    el["contador-temporadas"].textContent = catalog.contarTemporadas(estado.desenhos);
    el["contador-episodios"].textContent = catalog.contarEpisodios(estado.desenhos);
  }

  function montarOpcoesDeFiltro() {
    var selectPais = el["filtro-pais"];
    var paisAtual = selectPais.value;
    while (selectPais.options.length > 1) selectPais.remove(1);
    search.paisesDisponiveis(estado.desenhos).forEach(function (pais) {
      var opcao = document.createElement("option");
      opcao.value = pais;
      opcao.textContent = pais;
      selectPais.appendChild(opcao);
    });

    selectPais.value = paisAtual;
    estado.pais = selectPais.value;

    var selectStatus = el["filtro-disponibilidade"];
    var statusAtual = selectStatus.value;
    while (selectStatus.options.length > 1) selectStatus.remove(1);
    /* Ordem fixa e legível; só entram status presentes nos dados. */
    var ordem = ["completo", "parcial", "episodios_isolados",
                 "localizado_sem_link_direto", "nao_localizado", "nao_confirmado"];
    var presentes = search.statusDisponiveis(estado.desenhos);
    ordem.filter(function (s) { return presentes.indexOf(s) !== -1; })
      .forEach(function (status) {
        var opcao = document.createElement("option");
        opcao.value = status;
        opcao.textContent = catalog.statusInfo(status).rotulo;
        selectStatus.appendChild(opcao);
      });
    selectStatus.value = statusAtual;
    estado.disponibilidade = selectStatus.value;
  }

  /* Edições locais do admin (overrides em localStorage) mescladas
     sobre o catálogo publicado — só neste navegador. */
  function aplicarEdicoesLocais() {
    var admin = window.ArquivoNostalgia.admin;
    estado.desenhos = admin && admin.aplicarEdicoesLocais
      ? admin.aplicarEdicoesLocais(estado.desenhosBase)
      : estado.desenhosBase;
  }

  function atualizarCatalogo() {
    aplicarEdicoesLocais();
    montarOpcoesDeFiltro();
    renderizarContadores();
    renderizarHome();
    var casamento = (window.location.hash || "").match(/^#\/desenho\/(.+)$/);
    if (casamento) renderizarDetalhe(decodeURIComponent(casamento[1]));
  }

  /* ---------- página individual ---------- */

  function renderizarDetalhe(id) {
    var desenho = estado.desenhos.filter(function (d) { return d.id === id; })[0];

    el["view-home"].hidden = true;
    el["view-admin"].hidden = true;
    el["view-desenho"].hidden = false;

    if (!desenho) {
      document.title = "Desenho não encontrado — Arquivo Nostalgia";
      el["detalhe-conteudo"].innerHTML =
        '<p class="empty-state">Desenho não encontrado neste catálogo. ' +
        '<a href="#/">Voltar para a página inicial</a>.</p>';
      return;
    }

    document.title = (desenho.titulo_brasil || desenho.id) + " — Arquivo Nostalgia";
    var admin = window.ArquivoNostalgia.admin;
    el["detalhe-conteudo"].innerHTML = catalog.detalheHTML(desenho, {
      adminDesbloqueado: Boolean(admin && admin.adminDesbloqueado &&
        admin.adminDesbloqueado())
    });
    window.scrollTo(0, 0);
    var titulo = document.getElementById("detalhe-titulo");
    if (titulo) {
      titulo.setAttribute("tabindex", "-1");
      titulo.focus({ preventScroll: true });
    }
  }

  function renderizarCatalogo() {
    el["view-desenho"].hidden = true;
    el["view-admin"].hidden = true;
    el["view-home"].hidden = false;
    document.title = "Arquivo Nostalgia — Desenhos Clássicos";
  }

  /* ---------- roteamento por hash ---------- */

  function aplicarRota() {
    var hash = window.location.hash || "#/";
    var casamento = hash.match(/^#\/desenho\/(.+)$/);
    /* #/admin, #/admin/<desenhoId> ou
       #/admin/<desenhoId>/<temporada>/<episodio> (atalho da ficha) */
    var casamentoAdmin = hash.match(
      /^#\/admin(?:\/([^/]+)(?:\/(\d+)\/(\d+))?)?$/);
    if (casamentoAdmin) {
      el["view-home"].hidden = true;
      el["view-desenho"].hidden = true;
      el["view-admin"].hidden = false;
      document.title = "Área administrativa — Arquivo Nostalgia";
      window.scrollTo(0, 0);
      if (window.ArquivoNostalgia.admin) {
        window.ArquivoNostalgia.admin.mostrar(casamentoAdmin[1] ? {
          desenhoId: decodeURIComponent(casamentoAdmin[1]),
          temporada: casamentoAdmin[2] != null
            ? Number(casamentoAdmin[2]) : null,
          episodio: casamentoAdmin[3] != null
            ? Number(casamentoAdmin[3]) : null
        } : null);
      }
    } else if (casamento) {
      renderizarDetalhe(decodeURIComponent(casamento[1]));
    } else {
      renderizarCatalogo();
      /* Âncoras internas (#catalogo, #destaques, #sobre) rolam até a seção. */
      if (hash.length > 1 && hash !== "#/") {
        var alvo = document.getElementById(hash.slice(1));
        if (alvo) alvo.scrollIntoView();
      }
    }
  }

  /* ---------- eventos ---------- */

  function ligarEventos() {
    el["form-busca"].addEventListener("submit", function (evento) {
      evento.preventDefault(); /* busca é instantânea, sem recarregar */
    });

    el["campo-busca"].addEventListener("input", function () {
      estado.termo = el["campo-busca"].value;
      el["btn-limpar-busca"].hidden = !estado.termo;
      renderizarHome();
    });

    el["btn-limpar-busca"].addEventListener("click", function () {
      el["campo-busca"].value = "";
      estado.termo = "";
      el["btn-limpar-busca"].hidden = true;
      renderizarHome();
      el["campo-busca"].focus();
    });

    el["filtro-decada"].addEventListener("change", function () {
      estado.decada = el["filtro-decada"].value;
      renderizarHome();
    });
    el["filtro-pais"].addEventListener("change", function () {
      estado.pais = el["filtro-pais"].value;
      renderizarHome();
    });
    el["filtro-disponibilidade"].addEventListener("change", function () {
      estado.disponibilidade = el["filtro-disponibilidade"].value;
      renderizarHome();
    });
    el["ordenacao"].addEventListener("change", function () {
      estado.ordenacao = el["ordenacao"].value;
      renderizarHome();
    });

    el["btn-limpar-filtros"].addEventListener("click", function () {
      estado.termo = estado.decada = estado.pais = estado.disponibilidade = "";
      estado.ordenacao = "titulo";
      el["campo-busca"].value = "";
      el["btn-limpar-busca"].hidden = true;
      el["filtro-decada"].value = "";
      el["filtro-pais"].value = "";
      el["filtro-disponibilidade"].value = "";
      el["ordenacao"].value = "titulo";
      renderizarHome();
    });

    /* Vídeos da ficha (oficial + links do dono): player só após
       o clique, um por vez — YouTube youtube-nocookie, Vimeo ou
       arquivo .mp4/.webm; nunca abre o YouTube em nova aba. */
    el["detalhe-conteudo"].addEventListener("click", function (evento) {
      var botao = evento.target.closest
        ? evento.target.closest(
            ".btn-video[data-youtube-id], .btn-video[data-vimeo-id], " +
            ".btn-video[data-arquivo-url]") : null;
      if (!botao) return;

      var youtubeId = botao.getAttribute("data-youtube-id") || "";
      var vimeoId = botao.getAttribute("data-vimeo-id") || "";
      var arquivoUrl = catalog.urlSegura(
        botao.getAttribute("data-arquivo-url") || "");
      if (youtubeId && !catalog.youtubeIdValido(youtubeId)) return;
      if (vimeoId && !/^\d{5,}$/.test(vimeoId)) return;
      if (!youtubeId && !vimeoId && !arquivoUrl) return;

      /* Um por vez: remove players abertos e restaura os botões. */
      document.querySelectorAll(".video-embed").forEach(function (embed) {
        if (embed.hidden) return;
        embed.innerHTML = "";
        embed.hidden = true;
        var caixa = embed.closest(".video-player");
        var btn = caixa ? caixa.querySelector(".btn-video") : null;
        if (btn) btn.hidden = false;
      });

      var player = botao.closest(".video-player");
      var destino = player ? player.querySelector(".video-embed") : null;
      if (!destino) return;
      var titulo = botao.getAttribute("data-video-titulo") || "Vídeo";

      if (arquivoUrl && !youtubeId && !vimeoId) {
        var elemento = document.createElement("video");
        elemento.src = arquivoUrl;
        elemento.controls = true;
        elemento.autoplay = true;
        elemento.playsInline = true;
        elemento.preload = "metadata";
        elemento.setAttribute("aria-label", titulo);
        destino.appendChild(elemento);
      } else {
        var iframe = document.createElement("iframe");
        iframe.src = youtubeId
          ? "https://www.youtube-nocookie.com/embed/" +
            encodeURIComponent(youtubeId.trim()) + "?autoplay=1&rel=0"
          : "https://player.vimeo.com/video/" +
            encodeURIComponent(vimeoId) + "?autoplay=1";
        iframe.title = titulo;
        iframe.loading = "lazy";
        iframe.referrerPolicy = "strict-origin-when-cross-origin";
        iframe.allow = "accelerometer; autoplay; clipboard-write; " +
          "encrypted-media; gyroscope; picture-in-picture; web-share";
        iframe.allowFullscreen = true;
        destino.appendChild(iframe);
      }
      destino.hidden = false;
      botao.hidden = true;
    });

    /* Admin salvou edição local: remescla sem recarregar. */
    window.addEventListener("arquivo-nostalgia:edicoes", function () {
      if (estado.desenhosBase.length) atualizarCatalogo();
    });

    window.addEventListener("hashchange", aplicarRota);
  }

  /* ---------- erro de carregamento (ex.: abrir via file://) ---------- */

  function mostrarErro(erro) {
    var caixa = el["erro-carregamento"];
    caixa.hidden = false;
    caixa.innerHTML =
      "<strong>Não foi possível carregar o catálogo</strong> (<code>data/cartoons.json</code>)." +
      (window.location.protocol === "file:"
        ? " Você abriu o site direto do arquivo (<code>file://</code>) e o navegador bloqueia a leitura do JSON nesse modo. " +
          "Sirva a pasta com um servidor local — por exemplo <code>python3 -m http.server</code> — ou acesse pela versão publicada no GitHub Pages."
        : " Verifique se o arquivo <code>data/cartoons.json</code> existe e está válido. Detalhe técnico: " +
          catalog.escaparHTML(erro && erro.message ? erro.message : erro));
    el["resultado-status"].textContent = "Catálogo indisponível no momento.";
  }

  /* ---------- início ---------- */

  ligarEventos();
  aplicarRota(); /* #/admin funciona mesmo se o catálogo falhar */

  catalog.carregarCatalogo()
    .then(function (dados) {
      estado.desenhosBase = dados.desenhos;
      atualizarCatalogo();
      if (!/^#\/admin(\/|$)/.test(window.location.hash || "")) aplicarRota();
    })
    .catch(mostrarErro);
})();
