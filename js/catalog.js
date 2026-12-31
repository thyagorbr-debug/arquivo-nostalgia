/* ============================================================
   ARQUIVO NOSTALGIA — catalog.js
   Dados, rótulos de status, arte CSS/SVG dos cards e
   renderização (cards e página individual).
   Sem framework. Expõe window.ArquivoNostalgia.catalog.
   ============================================================ */
(function () {
  "use strict";

  var NS = (window.ArquivoNostalgia = window.ArquivoNostalgia || {});

  /* Rótulos honestos de disponibilidade no Internet Archive.
     Chaves = archive.status do schema em data/cartoons.json. */
  var STATUS_ARCHIVE = {
    completo: {
      rotulo: "Completo no Archive",
      mensagem: "Conteúdo completo localizado no Internet Archive."
    },
    parcial: {
      rotulo: "Parcial no Archive",
      mensagem: "Temporadas parcialmente disponíveis no Internet Archive — veja abaixo o que foi localizado."
    },
    episodios_isolados: {
      rotulo: "Episódios isolados",
      mensagem: "Apenas episódios isolados foram localizados no Internet Archive."
    },
    nao_localizado: {
      rotulo: "Não localizado",
      mensagem: "Nenhum conteúdo localizado no Internet Archive."
    },
    nao_confirmado: {
      rotulo: "A confirmar",
      mensagem: "Disponibilidade no Internet Archive ainda não confirmada para este desenho."
    },
    localizado_sem_link_direto: {
      rotulo: "Localizado, sem link direto",
      mensagem: "Conteúdo localizado no Internet Archive, mas sem link direto publicado: " +
        "a situação de direitos do item ainda não foi confirmada."
    }
  };

  function statusInfo(status) {
    return STATUS_ARCHIVE[status] || STATUS_ARCHIVE.nao_confirmado;
  }

  /* ---------- utilidades ---------- */

  function escaparHTML(valor) {
    return String(valor == null ? "" : valor)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* Só aceita URLs http(s) vindas do JSON (nunca javascript: etc.). */
  function urlSegura(url) {
    if (typeof url !== "string" || !url.trim()) return null;
    try {
      var u = new URL(url.trim());
      return (u.protocol === "http:" || u.protocol === "https:") ? u.href : null;
    } catch (e) {
      return null;
    }
  }

  function textoOuNaoConfirmado(valor) {
    if (valor === null || valor === undefined || valor === "") return null;
    return String(valor);
  }

  function iniciais(titulo) {
    var palavras = String(titulo || "?")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .trim()
      .split(/\s+/)
      .filter(function (p) { return !/^(o|a|os|as|de|do|da|e)$/i.test(p); });
    if (!palavras.length) return "?";
    return palavras.slice(0, 2).map(function (p) { return p[0].toUpperCase(); }).join("");
  }

  /* ---------- arte própria em SVG (sem capa oficial) ----------
     Pôster gerado: fundo na cor do desenho, faixas retrô,
     sol listrado anos 80, grade de perspectiva e iniciais. */
  function posterSVG(desenho, grande) {
    var cor = /^#[0-9a-fA-F]{3,8}$/.test(desenho.cor || "") ? desenho.cor : "#7b5cff";
    var titulo = desenho.titulo_brasil || desenho.titulo_original || "Desenho";
    var ini = escaparHTML(iniciais(titulo));
    var id = "g" + Math.random().toString(36).slice(2, 9);
    var rotulo = "Arte decorativa gerada para " + titulo + " (não é capa oficial)";

    return '' +
    '<svg viewBox="0 0 400 300" role="img" aria-label="' + escaparHTML(rotulo) + '" preserveAspectRatio="xMidYMid slice">' +
      '<defs>' +
        '<linearGradient id="' + id + 'bg" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0" stop-color="#241741"/>' +
          '<stop offset=".62" stop-color="' + cor + '"/>' +
          '<stop offset="1" stop-color="#120b20"/>' +
        '</linearGradient>' +
        '<linearGradient id="' + id + 'sol" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0" stop-color="#ffd23f"/>' +
          '<stop offset="1" stop-color="#ff2e88"/>' +
        '</linearGradient>' +
        '<clipPath id="' + id + 'clip"><circle cx="200" cy="128" r="74"/></clipPath>' +
      '</defs>' +
      '<rect width="400" height="300" fill="url(#' + id + 'bg)"/>' +
      /* estrelas / ruído de fita */
      '<g fill="#ffffff" opacity=".55">' +
        '<circle cx="36" cy="34" r="2"/><circle cx="92" cy="18" r="1.6"/><circle cx="330" cy="28" r="2"/>' +
        '<circle cx="368" cy="70" r="1.6"/><circle cx="52" cy="92" r="1.5"/><circle cx="352" cy="140" r="1.8"/>' +
      '</g>' +
      /* sol retrô listrado */
      '<g clip-path="url(#' + id + 'clip)">' +
        '<circle cx="200" cy="128" r="74" fill="url(#' + id + 'sol)"/>' +
        '<g fill="#241741" opacity=".85">' +
          '<rect x="120" y="146" width="160" height="5"/><rect x="120" y="160" width="160" height="7"/>' +
          '<rect x="120" y="176" width="160" height="9"/><rect x="120" y="194" width="160" height="12"/>' +
        '</g>' +
      '</g>' +
      /* grade de perspectiva (chão anos 80) */
      '<g stroke="#2ee6c8" stroke-width="1.6" opacity=".65">' +
        '<path d="M0 226 H400 M0 246 H400 M0 272 H400"/>' +
        '<path d="M200 214 L-60 300 M200 214 L60 300 M200 214 L150 300 M200 214 L250 300 M200 214 L340 300 M200 214 L460 300"/>' +
      '</g>' +
      /* iniciais do desenho */
      '<text x="200" y="' + (grande ? 148 : 146) + '" text-anchor="middle" ' +
        'font-family="Arial Black, Arial, sans-serif" font-weight="900" ' +
        'font-size="' + (grande ? 76 : 68) + '" fill="#ffffff" ' +
        'stroke="#17111f" stroke-width="3" paint-order="stroke" letter-spacing="2">' + ini + '</text>' +
      /* etiqueta de fita VHS */
      '<g transform="rotate(-3 200 262)">' +
        '<rect x="86" y="246" width="228" height="30" rx="5" fill="#fdf6e3"/>' +
        '<text x="200" y="267" text-anchor="middle" font-family="Courier New, monospace" ' +
          'font-size="15" font-weight="700" fill="#241741" letter-spacing="3">▶ VHS · REBOBINE</text>' +
      '</g>' +
      /* scanlines */
      '<g fill="#000000" opacity=".14">' +
        '<rect y="0" width="400" height="2"/><rect y="60" width="400" height="2"/>' +
        '<rect y="120" width="400" height="2"/><rect y="180" width="400" height="2"/>' +
        '<rect y="240" width="400" height="2"/>' +
      '</g>' +
    '</svg>';
  }

  /* ---------- contadores ---------- */

  function contarTemporadas(desenhos) {
    return desenhos.reduce(function (total, d) {
      return total + (Array.isArray(d.temporadas) ? d.temporadas.length : 0);
    }, 0);
  }

  function contarEpisodios(desenhos) {
    return desenhos.reduce(function (total, d) {
      if (!Array.isArray(d.temporadas)) return total;
      return total + d.temporadas.reduce(function (sub, t) {
        return sub + (Array.isArray(t.episodios) ? t.episodios.length : 0);
      }, 0);
    }, 0);
  }

  /* ---------- card do catálogo ---------- */

  function cardHTML(desenho) {
    var status = (desenho.archive && desenho.archive.status) || "nao_confirmado";
    var info = statusInfo(status);
    var chips = [];

    if (desenho.ano_estreia) chips.push('<span class="chip">' + escaparHTML(desenho.ano_estreia) + '</span>');
    if (desenho.decada_popularidade) {
      chips.push('<span class="chip">Anos ' + (String(desenho.decada_popularidade) === "1980" ? "80" : String(desenho.decada_popularidade) === "1990" ? "90" : "2000") + '</span>');
    }
    if (desenho.pais) chips.push('<span class="chip">' + escaparHTML(desenho.pais) + '</span>');
    chips.push('<span class="chip chip-status status-' + escaparHTML(status) + '">' +
      escaparHTML(info.rotulo) + '</span>');

    var original = desenho.titulo_original && desenho.titulo_original !== desenho.titulo_brasil
      ? '<p class="card-original">' + escaparHTML(desenho.titulo_original) + '</p>'
      : "";

    return '' +
    '<article class="card" style="--card-cor:' + escaparHTML(desenho.cor || "#7b5cff") + '">' +
      '<a class="card-link" href="#/desenho/' + encodeURIComponent(desenho.id) + '" ' +
         'aria-label="Ver ficha de ' + escaparHTML(desenho.titulo_brasil || desenho.id) + '">' +
        '<div class="card-poster">' + posterSVG(desenho, false) +
          (desenho.destaque ? '<span class="card-badge">★ DESTAQUE</span>' : '') +
        '</div>' +
        '<div class="card-body">' +
          '<h3 class="card-title">' + escaparHTML(desenho.titulo_brasil || desenho.titulo_original || desenho.id) + '</h3>' +
          original +
          '<div class="card-meta">' + chips.join("") + '</div>' +
        '</div>' +
      '</a>' +
    '</article>';
  }

  /* ---------- página individual ---------- */

  function metaItem(rotulo, valor) {
    var texto = textoOuNaoConfirmado(valor);
    return '<div class="meta-item"><dt>' + escaparHTML(rotulo) + '</dt>' +
      (texto
        ? '<dd>' + escaparHTML(texto) + '</dd>'
        : '<dd class="nao-confirmado">Não confirmado</dd>') +
      '</div>';
  }

  /* Botão de play de um link de vídeo (desenho ou episódio):
     YouTube youtube-nocookie / Vimeo / .mp4/.webm embarcam
     clique-para-carregar (handler em app.js, um por vez na
     página); outro link abre fora. */
  function acaoVideoHTML(url, titulo, rotulo, classeExtra) {
    var youtubeId = youtubeIdDeUrl(url);
    var vimeoId = youtubeId ? null : vimeoIdDeUrl(url);
    var ehArquivo = !youtubeId && !vimeoId &&
      /\.(mp4|webm)$/.test(new URL(url).pathname.toLowerCase());
    var classe = "btn btn-video" + (classeExtra ? " " + classeExtra : "");
    if (youtubeId) {
      return '<button type="button" class="' + classe + '" data-youtube-id="' +
        escaparHTML(youtubeId) + '" data-video-titulo="' + escaparHTML(titulo) +
        '" aria-label="Assistir aqui: ' + escaparHTML(titulo) + '">' +
        '<span class="btn-video-icone" aria-hidden="true">▶</span>' +
        "<span>" + escaparHTML(rotulo) + "</span></button>";
    }
    if (vimeoId) {
      return '<button type="button" class="' + classe + '" data-vimeo-id="' +
        escaparHTML(vimeoId) + '" data-video-titulo="' + escaparHTML(titulo) +
        '" aria-label="Assistir aqui: ' + escaparHTML(titulo) + '">' +
        '<span class="btn-video-icone" aria-hidden="true">▶</span>' +
        "<span>" + escaparHTML(rotulo) + "</span></button>";
    }
    if (ehArquivo) {
      return '<button type="button" class="' + classe + '" data-arquivo-url="' +
        escaparHTML(url) + '" data-video-titulo="' + escaparHTML(titulo) +
        '" aria-label="Assistir aqui: ' + escaparHTML(titulo) + '">' +
        '<span class="btn-video-icone" aria-hidden="true">▶</span>' +
        "<span>" + escaparHTML(rotulo) + "</span></button>";
    }
    return '<a class="' + classe + '" href="' + escaparHTML(url) +
      '" target="_blank" rel="noopener noreferrer" ' +
      'aria-label="Abrir em nova aba: ' + escaparHTML(titulo) + '">' +
      '<span class="btn-video-icone" aria-hidden="true">↗</span>' +
      "<span>" + escaparHTML(rotulo) + "</span></a>";
  }

  /* Episódio da ficha. Com video_url (link cadastrado pelo dono
     no admin ou publicado no JSON): botão ▶ Assistir com player
     embarcado. Sem link: como antes. Com o admin desbloqueado
     nesta sessão, atalho discreto para cadastrar/trocar o link
     direto neste episódio (#/admin/<id>/<temporada>/<episódio>). */
  function episodioHTML(episodio, contexto) {
    contexto = contexto || {};
    var link = urlSegura(episodio.link);
    var videoUrl = urlSegura(episodio.video_url);
    var meta = [];
    if (episodio.ano) meta.push(escaparHTML(episodio.ano));
    if (episodio.idioma) meta.push(escaparHTML(episodio.idioma));
    if (episodio.status) meta.push(escaparHTML(episodio.status));

    var nome = episodio.nome_original || "Episódio sem título confirmado";
    var acoes = "";
    if (videoUrl) {
      acoes += '<div class="video-player episode-player">' +
        acaoVideoHTML(videoUrl, nome, "Assistir", "btn-episodio-video") +
        '<div class="video-embed" hidden></div></div>';
    }
    if (link) {
      acoes += '<a class="btn btn-archive" href="' + escaparHTML(link) + '" target="_blank" rel="noopener noreferrer" ' +
        'aria-label="Assistir no Internet Archive: episódio ' + escaparHTML(episodio.numero) + ' — ' +
        escaparHTML(episodio.nome_original || "") + ' (abre em nova aba)">▶ Archive</a>';
    }
    if (contexto.adminDesbloqueado && contexto.desenhoId &&
        contexto.temporadaNumero != null && episodio.numero != null) {
      acoes += '<a class="episode-admin-link" href="#/admin/' +
        encodeURIComponent(contexto.desenhoId) + "/" +
        encodeURIComponent(contexto.temporadaNumero) + "/" +
        encodeURIComponent(episodio.numero) + '" ' +
        'aria-label="' + (videoUrl ? "Trocar" : "Adicionar") +
        " link de vídeo do episódio " + escaparHTML(episodio.numero) +
        " — " + escaparHTML(nome) + ' (área administrativa)">' +
        (videoUrl ? "✏ trocar vídeo" : "＋ adicionar vídeo") + "</a>";
    }
    if (!acoes) {
      acoes = '<span class="episode-sem-link">Sem link direto publicado</span>';
    }

    return '' +
    '<li class="episode">' +
      '<span class="episode-num" aria-label="Episódio ' + escaparHTML(episodio.numero) + '">' +
        escaparHTML(String(episodio.numero == null ? "?" : episodio.numero).padStart(2, "0")) + '</span>' +
      '<div class="episode-info">' +
        '<p class="episode-name">' + escaparHTML(nome) + '</p>' +
        (episodio.nome_traduzido
          ? '<p class="episode-translated">' + escaparHTML(episodio.nome_traduzido) + '</p>' : '') +
        (meta.length ? '<p class="episode-meta">' + meta.join(" · ") + '</p>' : '') +
      '</div>' +
      '<div class="episode-acoes">' + acoes + '</div>' +
    '</li>';
  }

  /* ---------- vídeo oficial embarcado (YouTube) ----------
     Campo opcional desenho.video_oficial:
       { youtube_id, titulo, canal, tipo: "abertura" | "trailer" }
     Só entra vídeo de canal oficial confirmado. O iframe
     youtube-nocookie só é criado após o clique no botão play
     (handler em app.js); nada abre o YouTube em nova aba. */
  var YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;

  function youtubeIdValido(id) {
    return typeof id === "string" && YOUTUBE_ID_RE.test(id.trim());
  }

  function videoOficialHTML(desenho) {
    var video = desenho.video_oficial || null;
    var tipo = video && typeof video.tipo === "string"
      ? video.tipo.toLowerCase() : "";
    var rotulo = tipo === "trailer" ? "Trailer oficial"
      : tipo === "abertura" ? "Abertura oficial" : "Vídeo oficial";

    if (!video || !youtubeIdValido(video.youtube_id)) {
      return '<section class="video-box" aria-labelledby="video-titulo">' +
        '<h2 id="video-titulo">Abertura oficial</h2>' +
        '<p class="video-sem-video">Nenhuma abertura ou trailer de canal oficial ' +
        'confirmado ainda para este desenho.</p></section>';
    }

    var id = video.youtube_id.trim();
    var titulo = video.titulo || (rotulo + " — " +
      (desenho.titulo_brasil || desenho.titulo_original || ""));
    var canal = video.canal || null;

    return '<section class="video-box" aria-labelledby="video-titulo">' +
      '<h2 id="video-titulo">' + escaparHTML(rotulo) + '</h2>' +
      '<div class="video-player">' +
        '<button type="button" class="btn btn-video" data-youtube-id="' + escaparHTML(id) + '" ' +
          'data-video-titulo="' + escaparHTML(titulo) + '" ' +
          'aria-label="Assistir aqui: ' + escaparHTML(titulo) +
          (canal ? ' (canal ' + escaparHTML(canal) + ')' : '') + '">' +
          '<span class="btn-video-icone" aria-hidden="true">▶</span>' +
          '<span>Assistir ' + (tipo === "trailer" ? "ao trailer" : "à abertura") + '</span>' +
        '</button>' +
        '<div class="video-embed" hidden></div>' +
      '</div>' +
      '<p class="video-titulo-video">' + escaparHTML(titulo) + '</p>' +
      (canal
        ? '<p class="video-credito">Vídeo do canal oficial <strong>' +
          escaparHTML(canal) + '</strong> no YouTube, exibido aqui mesmo.</p>'
        : '<p class="video-credito">Vídeo oficial no YouTube, exibido aqui mesmo.</p>') +
      '</section>';
  }

  /* ---------- vídeos do desenho (links do dono) ----------
     Campo desenho.videos: [{titulo,url}] cadastrado na área
     administrativa (edição local) ou publicado no JSON.
     Play embarcado clique-para-carregar, um por vez (handler
     em app.js): YouTube youtube-nocookie, Vimeo, .mp4/.webm;
     outro link abre fora. Seção só existe se houver vídeo. */
  function youtubeIdDeUrl(url) {
    var segura = urlSegura(url);
    if (!segura) return null;
    var u = new URL(segura);
    var host = u.hostname.replace(/^www\.|^m\./, "");
    var id = null;
    if (host === "youtu.be") {
      id = u.pathname.split("/").filter(Boolean)[0] || null;
    } else if (host === "youtube.com" || host === "youtube-nocookie.com" ||
               host === "music.youtube.com") {
      if (u.pathname === "/watch") id = u.searchParams.get("v");
      else {
        var m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
        if (m) id = m[1];
      }
    }
    return youtubeIdValido(id) ? id.trim() : null;
  }

  function vimeoIdDeUrl(url) {
    var segura = urlSegura(url);
    if (!segura) return null;
    var u = new URL(segura);
    var host = u.hostname.replace(/^www\./, "");
    if (host !== "vimeo.com" && host !== "player.vimeo.com") return null;
    var m = u.pathname.match(/\/(?:video\/)?(\d{5,})(?:[/?#]|$)/);
    return m ? m[1] : null;
  }

  function videosDesenhoHTML(desenho) {
    var videos = (Array.isArray(desenho.videos) ? desenho.videos : [])
      .filter(function (v) {
        return v && typeof v.titulo === "string" && v.titulo.trim() &&
          urlSegura(v.url);
      });
    if (!videos.length) return "";

    var itens = videos.map(function (video) {
      var titulo = video.titulo.trim();
      var url = urlSegura(video.url);
      var embarcavel = youtubeIdDeUrl(url) || vimeoIdDeUrl(url) ||
        /\.(mp4|webm)$/.test(new URL(url).pathname.toLowerCase());
      var acao = acaoVideoHTML(url, titulo,
        embarcavel ? "Assistir aqui" : "Abrir vídeo");

      return '<li class="desenho-video">' +
        '<p class="video-titulo-video">' + escaparHTML(titulo) + "</p>" +
        '<div class="video-player">' + acao +
          '<div class="video-embed" hidden></div>' +
        "</div></li>";
    }).join("");

    return '<section class="video-box" aria-labelledby="videos-desenho-titulo">' +
      '<h2 id="videos-desenho-titulo">Vídeos</h2>' +
      '<ul class="desenho-videos">' + itens + "</ul></section>";
  }

  function temporadasHTML(desenho, opcoes) {
    opcoes = opcoes || {};
    var temporadas = Array.isArray(desenho.temporadas) ? desenho.temporadas : [];
    if (!temporadas.length) {
      return '<section class="seasons" aria-labelledby="temporadas-titulo">' +
        '<h2 id="temporadas-titulo">Temporadas e episódios</h2>' +
        '<p class="empty-state">Nenhuma temporada catalogada ainda para este desenho.</p></section>';
    }

    var ordenadas = temporadas.slice().sort(function (a, b) {
      return (a.numero || 0) - (b.numero || 0);
    });

    var html = '<section class="seasons" aria-labelledby="temporadas-titulo">' +
      '<h2 id="temporadas-titulo">Temporadas e episódios</h2>' +
      (opcoes.adminDesbloqueado
        ? '<p class="seasons-admin"><a class="btn btn-ghost" href="#/admin/' +
          encodeURIComponent(desenho.id) + '">✏ Editar vídeos dos episódios (admin)</a></p>'
        : "");

    ordenadas.forEach(function (temporada, indice) {
      var episodios = (Array.isArray(temporada.episodios) ? temporada.episodios : [])
        .slice()
        .sort(function (a, b) { return (a.numero || 0) - (b.numero || 0); });

      /* nome_temporada cobre arco/saga (ex.: animes):
         "Temporada 1 — Saga do Santuário" ou só o nome. */
      var nome = typeof temporada.nome_temporada === "string" &&
        temporada.nome_temporada.trim() ? temporada.nome_temporada.trim() : null;
      var tituloTemporada = temporada.numero != null
        ? "Temporada " + temporada.numero + (nome ? " — " + nome : "")
        : (nome || "Temporada");

      /* <details> recolhível: primeira temporada aberta. */
      html += '<details class="season"' + (indice === 0 ? " open" : "") + '>' +
        '<summary class="season-head">' +
          '<span class="season-title">' + escaparHTML(tituloTemporada) + '</span>' +
          '<span class="season-count">' + episodios.length +
            (episodios.length === 1 ? " episódio catalogado" : " episódios catalogados") + '</span>' +
        '</summary>' +
        (episodios.length
          ? '<ol class="episode-list">' + episodios.map(function (episodio) {
              return episodioHTML(episodio, {
                desenhoId: desenho.id,
                temporadaNumero: temporada.numero,
                adminDesbloqueado: Boolean(opcoes.adminDesbloqueado)
              });
            }).join("") + '</ol>'
          : '<p class="empty-state season-empty">Nenhum episódio catalogado nesta temporada.</p>') +
        '</details>';
    });

    return html + '</section>';
  }

  function detalheHTML(desenho, opcoes) {
    var archive = desenho.archive || {};
    var status = archive.status || "nao_confirmado";
    var info = statusInfo(status);
    var urlArchive = urlSegura(archive.url_publicavel);

    var emissoras = Array.isArray(desenho.emissoras_brasil) && desenho.emissoras_brasil.length
      ? desenho.emissoras_brasil.join(", ")
      : null;

    var dublagem = archive.dublagem_pt === true ? "Sim"
      : archive.dublagem_pt === false ? "Não" : null;

    var decada = desenho.decada_popularidade
      ? (String(desenho.decada_popularidade) === "1980" ? "Anos 80" : String(desenho.decada_popularidade) === "1990" ? "Anos 90" : "Anos 2000")
      : null;

    var totais = null;
    if (desenho.temporadas_total != null || desenho.episodios_total != null) {
      var partes = [];
      if (desenho.temporadas_total != null) partes.push(desenho.temporadas_total + " temporada(s)");
      if (desenho.episodios_total != null) partes.push(desenho.episodios_total + " episódio(s)");
      totais = partes.join(" · ");
    }

    return '' +
    '<div class="detail-hero" style="--card-cor:' + escaparHTML(desenho.cor || "#7b5cff") + '">' +
      '<div class="detail-poster">' + posterSVG(desenho, true) + '</div>' +
      '<div class="detail-titles">' +
        '<h1 id="detalhe-titulo">' + escaparHTML(desenho.titulo_brasil || desenho.titulo_original || desenho.id) + '</h1>' +
        (desenho.titulo_original
          ? '<p class="detail-original">' + escaparHTML(desenho.titulo_original) + '</p>' : '') +
        '<p class="detail-sinopse">' +
          escaparHTML(desenho.sinopse || "Sinopse ainda não catalogada para este desenho.") + '</p>' +
        '<dl class="meta-grid">' +
          metaItem("Ano de estreia", desenho.ano_estreia) +
          metaItem("País de origem", desenho.pais) +
          metaItem("Estúdio", desenho.estudio) +
          metaItem("Emissoras no Brasil", emissoras) +
          metaItem("Década de popularidade no Brasil", decada) +
          metaItem("Temporadas / episódios (total)", totais) +
        '</dl>' +
      '</div>' +
    '</div>' +

    videoOficialHTML(desenho) +

    videosDesenhoHTML(desenho) +

    '<section class="archive-box" aria-labelledby="archive-titulo">' +
      '<h2 id="archive-titulo">Internet Archive</h2>' +
      '<p><span class="chip chip-status status-' + escaparHTML(status) + '">' +
        escaparHTML(info.rotulo) + '</span></p>' +
      '<p>' + escaparHTML(info.mensagem) + '</p>' +
      (archive.idioma ? '<p>Idioma do conteúdo localizado: <strong>' + escaparHTML(archive.idioma) + '</strong>.</p>' : '') +
      (dublagem ? '<p>Dublagem em português: <strong>' + escaparHTML(dublagem) + '</strong>.</p>' : '') +
      (archive.observacao ? '<p>' + escaparHTML(archive.observacao) + '</p>' : '') +
      (urlArchive
        ? '<a class="btn btn-archive" href="' + escaparHTML(urlArchive) + '" target="_blank" rel="noopener noreferrer" ' +
          'aria-label="Abrir conteúdo de ' + escaparHTML(desenho.titulo_brasil || desenho.id) +
          ' no Internet Archive (abre em nova aba)">▶ Abrir no Internet Archive</a>'
        : '') +
    '</section>' +

    temporadasHTML(desenho, opcoes) +

    ((Array.isArray(desenho.fontes) && desenho.fontes.length) || desenho.notas
      ? '<section class="archive-box" aria-labelledby="fontes-titulo">' +
          '<h2 id="fontes-titulo">Fontes e notas da pesquisa</h2>' +
          (desenho.notas ? '<p>' + escaparHTML(desenho.notas) + '</p>' : '') +
          (Array.isArray(desenho.fontes) && desenho.fontes.length
            ? '<ul>' + desenho.fontes.map(function (fonte) {
                var url = urlSegura(fonte);
                return url
                  ? '<li><a href="' + escaparHTML(url) + '" target="_blank" rel="noopener noreferrer">' + escaparHTML(url) + '</a></li>'
                  : '';
              }).join('') + '</ul>'
            : '') +
        '</section>'
      : '');
  }

  /* ---------- carregamento dos dados ---------- */

  function carregarCatalogo() {
    return fetch("data/cartoons.json", { cache: "no-cache" })
      .then(function (resposta) {
        if (!resposta.ok) throw new Error("HTTP " + resposta.status);
        return resposta.json();
      })
      .then(function (dados) {
        var desenhos = dados && Array.isArray(dados.desenhos) ? dados.desenhos : [];
        return { geradoEm: dados ? dados.gerado_em : null, desenhos: desenhos };
      });
  }

  NS.catalog = {
    STATUS_ARCHIVE: STATUS_ARCHIVE,
    statusInfo: statusInfo,
    escaparHTML: escaparHTML,
    urlSegura: urlSegura,
    posterSVG: posterSVG,
    cardHTML: cardHTML,
    detalheHTML: detalheHTML,
    youtubeIdValido: youtubeIdValido,
    videoOficialHTML: videoOficialHTML,
    videosDesenhoHTML: videosDesenhoHTML,
    episodioHTML: episodioHTML,
    temporadasHTML: temporadasHTML,
    contarTemporadas: contarTemporadas,
    contarEpisodios: contarEpisodios,
    carregarCatalogo: carregarCatalogo
  };
})();
