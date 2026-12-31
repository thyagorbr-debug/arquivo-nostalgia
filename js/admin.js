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
   - A aba "Editar catálogo" guarda overrides locais sobre
     data/cartoons.json (sem alterar o arquivo): home, busca
     e ficha deste navegador refletem as edições, os links
     de vídeo de cada desenho e o link de vídeo de cada
     episódio (campo video_url do episódio no merge), mas o
     visitante público só vê depois que o dono exportar o
     catálogo mesclado e mandar publicar o JSON.
   - Quem tiver acesso ao aparelho desbloqueado pode ver
     os links. Não guarde link sensível aqui.
   ============================================================ */
(function (global) {
  "use strict";

  var CHAVE_PIN = "arquivo-nostalgia-admin-pin-v1";
  var CHAVE_VIDEOS = "arquivo-nostalgia-admin-videos-v1";
  var CHAVE_EDICOES = "arquivo-nostalgia-admin-catalogo-v1";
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

  /* ---------- edição do catálogo (overrides locais) ----------
     As edições do dono NÃO alteram data/cartoons.json: ficam em
     localStorage como { overrides: {id: camposAlterados},
     adicionados: [desenhoNovo...] } e são mescladas sobre o
     catálogo base na carga (home/busca/ficha neste navegador).
     Para valer para o visitante público, o dono exporta o
     catálogo mesclado e manda publicar o JSON. */
  var CAMPOS_EDITAVEIS = [
    "titulo_brasil", "titulo_original", "ano_estreia", "pais",
    "estudio", "emissoras_brasil", "decada_popularidade",
    "sinopse", "destaque", "videos", "episodios_video"
  ];
  var DECADAS_VALIDAS = ["1980", "1990", "2000"];

  function clonarJSON(valor) {
    return valor == null ? valor : JSON.parse(JSON.stringify(valor));
  }

  function textoLimpo(valor, maximo) {
    if (typeof valor !== "string") return null;
    var texto = valor.trim();
    return texto ? texto.slice(0, maximo || 500) : null;
  }

  /* "Os Cavaleiros do Zodíaco!" -> "os-cavaleiros-do-zodiaco" */
  function slugificar(texto) {
    var slug = String(texto == null ? "" : texto)
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/g, "");
    return slug || "desenho";
  }

  function slugUnico(base, idsExistentes) {
    var usados = {};
    (idsExistentes || []).forEach(function (id) { usados[id] = true; });
    var slug = slugificar(base);
    if (!usados[slug]) return slug;
    var n = 2;
    while (usados[slug + "-" + n]) n++;
    return slug + "-" + n;
  }

  function anoValido(valor) {
    if (valor === null || valor === undefined || valor === "") return null;
    var ano = Number(valor);
    return Number.isInteger(ano) && ano >= 1900 && ano <= 2100 ? ano : undefined;
  }

  function decadaValida(valor) {
    if (valor === null || valor === undefined || valor === "") return null;
    var decada = String(valor);
    return DECADAS_VALIDAS.indexOf(decada) !== -1 ? decada : undefined;
  }

  function normalizarEmissoras(valor) {
    var lista = Array.isArray(valor) ? valor
      : (typeof valor === "string" ? valor.split(",") : []);
    var vistas = {}, saida = [];
    lista.forEach(function (item) {
      var nome = textoLimpo(typeof item === "string" ? item : "", 80);
      if (nome && !vistas[nome.toLowerCase()]) {
        vistas[nome.toLowerCase()] = true;
        saida.push(nome);
      }
    });
    return saida.slice(0, 20);
  }

  /* Links de vídeo do desenho: [{titulo,url}] só http/https.
     Entradas inválidas são descartadas aqui; o formulário
     valida antes e avisa o dono em vez de descartar calado. */
  function normalizarVideosDesenho(lista) {
    if (!Array.isArray(lista)) return [];
    var saida = [];
    lista.forEach(function (item) {
      if (!item || typeof item !== "object") return;
      var titulo = textoLimpo(item.titulo, 200);
      var url = urlValida(item.url);
      if (titulo && url) saida.push({ titulo: titulo, url: url });
    });
    return saida.slice(0, 100);
  }

  /* ---------- link de vídeo POR EPISÓDIO ----------
     No override local, os links ficam num mapa
       episodios_video: { "temporada:episodio": url | null }
     (ex.: { "1:1": "https://youtube.com/watch?v=…" }).
     null é a lápide que apaga um video_url já publicado no
     catálogo base. No merge/exportação, cada link vira o campo
     `video_url` dentro do episódio — o mapa nunca vaza para o
     JSON publicado. A chave usa os números reais de temporada
     e episódio (únicos por desenho no catálogo). */
  var CHAVE_EPISODIO_RE = /^\d+:\d+$/;

  function chaveEpisodio(numeroTemporada, numeroEpisodio) {
    var t = Number(numeroTemporada), e = Number(numeroEpisodio);
    if (!Number.isInteger(t) || !Number.isInteger(e) || t < 0 || e < 0) {
      return null;
    }
    return t + ":" + e;
  }

  /* Sanitiza o mapa: só chaves "T:E", só URL http(s) ou null
     (lápide). Chaves ordenadas numericamente para o diff ser
     estável. Mapa vazio vira {} (quem chama decide omitir). */
  function normalizarLinksEpisodios(mapa) {
    var saida = {};
    if (!mapa || typeof mapa !== "object" || Array.isArray(mapa)) return saida;
    Object.keys(mapa)
      .filter(function (chave) { return CHAVE_EPISODIO_RE.test(chave); })
      .sort(function (a, b) {
        var pa = a.split(":"), pb = b.split(":");
        return (Number(pa[0]) - Number(pb[0])) ||
          (Number(pa[1]) - Number(pb[1]));
      })
      .slice(0, 2000)
      .forEach(function (chave) {
        if (mapa[chave] === null) { saida[chave] = null; return; }
        var url = urlValida(mapa[chave]);
        if (url) saida[chave] = url;
      });
    return saida;
  }

  /* Mapa "T:E" -> url a partir dos video_url de um desenho
     (base publicado, importado ou já mesclado). */
  function linksEpisodiosDeDesenho(desenho) {
    var mapa = {};
    (desenho && Array.isArray(desenho.temporadas)
      ? desenho.temporadas : []).forEach(function (temporada) {
      (temporada && Array.isArray(temporada.episodios)
        ? temporada.episodios : []).forEach(function (episodio) {
        var chave = episodio &&
          chaveEpisodio(temporada.numero, episodio.numero);
        var url = episodio && urlValida(episodio.video_url);
        if (chave && url) mapa[chave] = url;
      });
    });
    return normalizarLinksEpisodios(mapa);
  }

  function contarLinksEpisodios(desenho) {
    return Object.keys(linksEpisodiosDeDesenho(desenho)).length;
  }

  /* Diff do mapa novo contra o desenho base: link novo/alterado
     entra com a URL; link que existia no base e sumiu entra
     como null (lápide); igual ao base não entra. */
  function diferencaLinksEpisodios(desenhoBase, mapaNovo) {
    var antes = linksEpisodiosDeDesenho(desenhoBase);
    var depois = normalizarLinksEpisodios(mapaNovo);
    var diff = {};
    Object.keys(depois).forEach(function (chave) {
      if (depois[chave] === null) {
        if (antes[chave]) diff[chave] = null;
      } else if (antes[chave] !== depois[chave]) {
        diff[chave] = depois[chave];
      }
    });
    Object.keys(antes).forEach(function (chave) {
      if (!(chave in depois)) diff[chave] = null;
    });
    return normalizarLinksEpisodios(diff);
  }

  /* Aplica o mapa sobre um desenho (já clonado): grava/apaga
     video_url em cada episódio correspondente. */
  function aplicarLinksEpisodios(desenho, mapaBruto) {
    var mapa = normalizarLinksEpisodios(mapaBruto);
    (desenho && Array.isArray(desenho.temporadas)
      ? desenho.temporadas : []).forEach(function (temporada) {
      (temporada && Array.isArray(temporada.episodios)
        ? temporada.episodios : []).forEach(function (episodio) {
        if (!episodio || typeof episodio !== "object") return;
        /* video_url inválido vindo do JSON nunca é exibido */
        if ("video_url" in episodio && !urlValida(episodio.video_url)) {
          delete episodio.video_url;
        }
        var chave = chaveEpisodio(temporada.numero, episodio.numero);
        if (chave && chave in mapa) {
          if (mapa[chave]) episodio.video_url = mapa[chave];
          else delete episodio.video_url;
        }
      });
    });
    return desenho;
  }

  /* Busca de episódio no admin: sem acento, por nome original/
     traduzido, número, "t1e1" ou "temporada 1 episodio 1". */
  function normalizarBusca(texto) {
    return String(texto == null ? "" : texto)
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().trim();
  }

  function episodioCorrespondeBusca(temporada, episodio, termo) {
    var consulta = normalizarBusca(termo);
    if (!consulta) return true;
    if (!episodio) return false;
    var t = temporada ? temporada.numero : null;
    var texto = normalizarBusca([
      episodio.nome_original, episodio.nome_traduzido, episodio.ano,
      "episodio " + episodio.numero,
      "temporada " + t + " episodio " + episodio.numero,
      "t" + t + "e" + episodio.numero,
      temporada && temporada.nome_temporada
    ].filter(Boolean).join(" | "));
    return consulta.split(/\s+/).every(function (palavra) {
      return texto.indexOf(palavra) !== -1;
    });
  }

  /* Sanitiza os campos editáveis presentes em `obj`.
     Retorna só as chaves presentes e válidas (override parcial);
     campo presente mas inválido é omitido. */
  function normalizarCamposEditaveis(obj) {
    var campos = {};
    if (!obj || typeof obj !== "object") return campos;
    if ("titulo_brasil" in obj) {
      var tb = textoLimpo(obj.titulo_brasil, 200);
      if (tb) campos.titulo_brasil = tb;
    }
    if ("titulo_original" in obj) {
      campos.titulo_original = textoLimpo(obj.titulo_original, 200);
    }
    if ("ano_estreia" in obj) {
      var ano = anoValido(obj.ano_estreia);
      if (ano !== undefined) campos.ano_estreia = ano;
    }
    if ("pais" in obj) campos.pais = textoLimpo(obj.pais, 80);
    if ("estudio" in obj) campos.estudio = textoLimpo(obj.estudio, 120);
    if ("emissoras_brasil" in obj) {
      campos.emissoras_brasil = normalizarEmissoras(obj.emissoras_brasil);
    }
    if ("decada_popularidade" in obj) {
      var decada = decadaValida(obj.decada_popularidade);
      if (decada !== undefined) campos.decada_popularidade = decada;
    }
    if ("sinopse" in obj) campos.sinopse = textoLimpo(obj.sinopse, 2000);
    if ("destaque" in obj) campos.destaque = obj.destaque === true;
    if ("videos" in obj) campos.videos = normalizarVideosDesenho(obj.videos);
    if ("episodios_video" in obj) {
      var links = normalizarLinksEpisodios(obj.episodios_video);
      if (Object.keys(links).length) campos.episodios_video = links;
    }
    return campos;
  }

  /* Validação do formulário do editor: devolve {campos, erros}.
     Diferente da sanitização, aqui nada é descartado calado. */
  function validarFormularioDesenho(bruto) {
    bruto = bruto || {};
    var erros = [];
    if (!textoLimpo(bruto.titulo_brasil, 200)) {
      erros.push("O título no Brasil é obrigatório.");
    }
    if (anoValido(bruto.ano_estreia) === undefined) {
      erros.push("Ano de estreia inválido: use um ano entre 1900 e 2100, ou deixe vazio.");
    }
    if (decadaValida(bruto.decada_popularidade) === undefined) {
      erros.push("Década inválida: escolha Anos 80, Anos 90, Anos 2000 ou não confirmada.");
    }
    (Array.isArray(bruto.videos) ? bruto.videos : []).forEach(function (video, i) {
      var titulo = video && typeof video.titulo === "string" ? video.titulo.trim() : "";
      var url = video && typeof video.url === "string" ? video.url.trim() : "";
      if (!titulo && !url) return; /* linha vazia é ignorada */
      if (!titulo) erros.push("Vídeo " + (i + 1) + ": falta o título.");
      if (!urlValida(url)) {
        erros.push("Vídeo " + (i + 1) + ": link inválido — cole um endereço http:// ou https:// completo.");
      }
    });
    return { campos: normalizarCamposEditaveis(bruto), erros: erros };
  }

  function extrairCamposEditaveis(desenho) {
    var bruto = {};
    CAMPOS_EDITAVEIS.forEach(function (campo) {
      /* episodios_video não é campo do desenho: deriva dos
         video_url dos episódios (base/importado/mesclado). */
      if (campo === "episodios_video") {
        bruto[campo] = linksEpisodiosDeDesenho(desenho);
        return;
      }
      bruto[campo] = desenho && campo in desenho ? desenho[campo]
        : (campo === "videos" || campo === "emissoras_brasil" ? []
          : campo === "destaque" ? false : null);
    });
    var campos = normalizarCamposEditaveis(bruto);
    /* Mapa presente mesmo vazio: importação que removeu todos
       os links precisa gerar as lápides no diff. */
    campos.episodios_video = bruto.episodios_video;
    /* titulo_brasil ausente no base não pode sumir do diff */
    if (!campos.titulo_brasil && desenho && desenho.titulo_brasil) {
      campos.titulo_brasil = String(desenho.titulo_brasil);
    }
    return campos;
  }

  /* Só os campos que mudaram em relação ao desenho base.
     episodios_video tem diff próprio (com lápide null para
     link publicado que foi removido). */
  function diferencaDeCampos(desenhoBase, camposNovos) {
    var antes = extrairCamposEditaveis(desenhoBase);
    var diff = {};
    CAMPOS_EDITAVEIS.forEach(function (campo) {
      if (campo === "episodios_video") {
        if (campo in camposNovos) {
          var diffLinks = diferencaLinksEpisodios(desenhoBase,
            camposNovos.episodios_video);
          if (Object.keys(diffLinks).length) {
            diff.episodios_video = diffLinks;
          }
        }
        return;
      }
      if (JSON.stringify(antes[campo] == null ? null : antes[campo]) !==
          JSON.stringify(camposNovos[campo] == null ? null : camposNovos[campo])) {
        diff[campo] = clonarJSON(camposNovos[campo]);
      }
    });
    return diff;
  }

  /* Desenho adicionado localmente: campos mínimos + defaults
     honestos; preserva extras vindos de importação (temporadas,
     archive etc.) sem deixar id/campos inválidos passarem. */
  function normalizarDesenhoAdicionado(obj) {
    if (!obj || typeof obj !== "object") return null;
    var campos = normalizarCamposEditaveis(obj);
    if (!campos.titulo_brasil) return null;
    var desenho = clonarJSON(obj);
    Object.keys(campos).forEach(function (campo) { desenho[campo] = campos[campo]; });
    desenho.id = slugificar(obj.id || campos.titulo_brasil);
    if (!("titulo_original" in desenho)) desenho.titulo_original = null;
    if (!("ano_estreia" in desenho)) desenho.ano_estreia = null;
    if (!("pais" in desenho)) desenho.pais = null;
    if (!("estudio" in desenho)) desenho.estudio = null;
    if (!Array.isArray(desenho.emissoras_brasil)) desenho.emissoras_brasil = [];
    if (!("decada_popularidade" in desenho)) desenho.decada_popularidade = null;
    if (!("sinopse" in desenho)) desenho.sinopse = null;
    if (typeof desenho.destaque !== "boolean") desenho.destaque = false;
    if (!Array.isArray(desenho.videos)) desenho.videos = [];
    if (!/^#[0-9a-fA-F]{3,8}$/.test(desenho.cor || "")) desenho.cor = "#7b5cff";
    if (!desenho.archive || typeof desenho.archive !== "object") {
      desenho.archive = { status: "nao_confirmado", idioma: null,
        dublagem_pt: null, url_publicavel: null,
        observacao: "Desenho adicionado pelo dono na área administrativa; " +
          "disponibilidade no Internet Archive ainda não pesquisada." };
    }
    if (!Array.isArray(desenho.temporadas)) desenho.temporadas = [];
    /* video_url de episódio: só http(s) sobrevive; o mapa
       episodios_video (se vier) é aplicado e não fica no desenho. */
    aplicarLinksEpisodios(desenho, obj.episodios_video);
    delete desenho.episodios_video;
    ["temporadas_total", "episodios_total"].forEach(function (campo) {
      var total = desenho[campo] == null || desenho[campo] === ""
        ? null : Number(desenho[campo]);
      desenho[campo] = Number.isInteger(total) && total >= 0 ? total : null;
    });
    return desenho;
  }

  function normalizarEdicoes(obj) {
    var edicoes = { versao: 1, overrides: {}, adicionados: [] };
    if (!obj || typeof obj !== "object") return edicoes;
    if (obj.overrides && typeof obj.overrides === "object") {
      Object.keys(obj.overrides).forEach(function (id) {
        var campos = normalizarCamposEditaveis(obj.overrides[id]);
        if (Object.keys(campos).length) edicoes.overrides[id] = campos;
      });
    }
    if (Array.isArray(obj.adicionados)) {
      var ids = {};
      obj.adicionados.forEach(function (item) {
        var desenho = normalizarDesenhoAdicionado(item);
        if (desenho && !ids[desenho.id]) {
          ids[desenho.id] = true;
          edicoes.adicionados.push(desenho);
        }
      });
    }
    return edicoes;
  }

  /* Merge: base clonada + overrides parciais + adicionados.
     Flags _editadoLocal/_adicionadoLocal são só para a interface
     do admin e são removidas na exportação. */
  function aplicarEdicoes(desenhosBase, edicoesBrutas) {
    var edicoes = normalizarEdicoes(edicoesBrutas);
    var idsBase = {};
    var resultado = (Array.isArray(desenhosBase) ? desenhosBase : [])
      .map(function (desenho) {
        var copia = clonarJSON(desenho);
        idsBase[copia.id] = true;
        delete copia.episodios_video; /* mapa interno, nunca campo */
        var override = edicoes.overrides[copia.id];
        if (override) {
          Object.keys(override).forEach(function (campo) {
            if (campo === "episodios_video") return;
            copia[campo] = clonarJSON(override[campo]);
          });
          /* Links por episódio viram video_url no episódio. */
          aplicarLinksEpisodios(copia, override.episodios_video);
          copia._editadoLocal = true;
        } else {
          aplicarLinksEpisodios(copia, null); /* sanitiza video_url do base */
        }
        return copia;
      });
    edicoes.adicionados.forEach(function (desenho) {
      if (idsBase[desenho.id]) return; /* colisão com o base: base vence */
      var copia = clonarJSON(desenho);
      copia._adicionadoLocal = true;
      resultado.push(copia);
    });
    return resultado;
  }

  /* Importação de um catálogo completo (exportado daqui ou o
     cartoons.json já publicado): vira overrides + adicionados.
     Desenho do base ausente no importado NÃO é apagado (a área
     não exclui desenho do catálogo base). */
  function edicoesDeCatalogoImportado(desenhosBase, desenhosImportados) {
    var basePorId = {};
    (desenhosBase || []).forEach(function (d) { basePorId[d.id] = d; });
    var edicoes = { versao: 1, overrides: {}, adicionados: [] };
    var relatorio = { editados: 0, adicionados: 0, ignorados: 0 };
    var idsVistos = {};
    (Array.isArray(desenhosImportados) ? desenhosImportados : [])
      .forEach(function (item) {
        if (!item || typeof item !== "object" || !item.id || idsVistos[item.id]) {
          relatorio.ignorados++;
          return;
        }
        idsVistos[item.id] = true;
        if (basePorId[item.id]) {
          var diff = diferencaDeCampos(basePorId[item.id],
            extrairCamposEditaveis(item));
          if (Object.keys(diff).length) {
            edicoes.overrides[item.id] = diff;
            relatorio.editados++;
          }
        } else {
          var novo = normalizarDesenhoAdicionado(item);
          if (novo) { edicoes.adicionados.push(novo); relatorio.adicionados++; }
          else relatorio.ignorados++;
        }
      });
    return { edicoes: edicoes, relatorio: relatorio };
  }

  /* Salva/limpa o link de UM episódio nas edições locais.
     url null/"" limpa. Desenho do base: recalcula o diff
     episodios_video contra o base (preservando os demais
     campos do override). Desenho adicionado: grava direto no
     video_url do episódio. Retorna {ok, edicoes} ou {ok:false, erro}. */
  function aplicarLinkEpisodioEdicoes(edicoesBrutas, desenhosBase,
                                      desenhoId, chave, urlBruta) {
    if (!CHAVE_EPISODIO_RE.test(chave || "")) {
      return { ok: false, erro: "Episódio inválido." };
    }
    var limpando = urlBruta === null || urlBruta === undefined ||
      (typeof urlBruta === "string" && !urlBruta.trim());
    var url = limpando ? null : urlValida(urlBruta);
    if (!limpando && !url) {
      return { ok: false, erro: "Link inválido: cole um endereço " +
        "http:// ou https:// completo (YouTube, Vimeo ou .mp4/.webm)." };
    }
    var edicoes = normalizarEdicoes(edicoesBrutas);
    var partes = chave.split(":");
    var numTemporada = Number(partes[0]), numEpisodio = Number(partes[1]);

    function episodioExiste(desenho) {
      return (desenho && Array.isArray(desenho.temporadas)
        ? desenho.temporadas : []).some(function (temporada) {
        return temporada && Number(temporada.numero) === numTemporada &&
          (Array.isArray(temporada.episodios) ? temporada.episodios : [])
            .some(function (ep) {
              return ep && Number(ep.numero) === numEpisodio;
            });
      });
    }

    var adicionado = null;
    edicoes.adicionados.forEach(function (d) {
      if (d.id === desenhoId) adicionado = d;
    });
    if (adicionado) {
      if (!episodioExiste(adicionado)) {
        return { ok: false, erro: "Episódio não encontrado neste desenho." };
      }
      var mapaAdicionado = {};
      mapaAdicionado[chave] = url;
      aplicarLinksEpisodios(adicionado, mapaAdicionado);
      return { ok: true, edicoes: normalizarEdicoes(edicoes) };
    }

    var base = (Array.isArray(desenhosBase) ? desenhosBase : [])
      .filter(function (d) { return d && d.id === desenhoId; })[0];
    if (!base) return { ok: false, erro: "Desenho não encontrado." };
    if (!episodioExiste(base)) {
      return { ok: false, erro: "Episódio não encontrado neste desenho." };
    }
    /* Mapa atual mesclado (base + override) com a alteração. */
    var mesclado = aplicarEdicoes([base], edicoes)[0];
    var mapaAtual = linksEpisodiosDeDesenho(mesclado);
    if (url) mapaAtual[chave] = url;
    else delete mapaAtual[chave];
    var diffLinks = diferencaLinksEpisodios(base, mapaAtual);
    var override = edicoes.overrides[desenhoId] || {};
    if (Object.keys(diffLinks).length) override.episodios_video = diffLinks;
    else delete override.episodios_video;
    if (Object.keys(override).length) edicoes.overrides[desenhoId] = override;
    else delete edicoes.overrides[desenhoId];
    return { ok: true, edicoes: normalizarEdicoes(edicoes) };
  }

  function semFlagsLocais(desenho) {
    var copia = clonarJSON(desenho);
    Object.keys(copia).forEach(function (chave) {
      if (chave.charAt(0) === "_" || chave === "episodios_video") {
        delete copia[chave];
      }
    });
    return copia;
  }

  /* JSON completo mesclado, pronto para virar o novo
     data/cartoons.json quando o dono mandar publicar. */
  function catalogoParaExportar(dadosBase, edicoes, geradoEm) {
    var base = dadosBase && Array.isArray(dadosBase.desenhos)
      ? dadosBase.desenhos : [];
    return {
      gerado_em: geradoEm || (dadosBase && dadosBase.gerado_em) || null,
      desenhos: aplicarEdicoes(base, edicoes).map(semFlagsLocais)
    };
  }

  var api = {
    escaparHTML: escaparHTML, urlValida: urlValida,
    youtubeIdDe: youtubeIdDe, vimeoIdDe: vimeoIdDe,
    tipoDeVideo: tipoDeVideo, pinValido: pinValido,
    normalizarVideo: normalizarVideo,
    CAMPOS_EDITAVEIS: CAMPOS_EDITAVEIS,
    slugificar: slugificar, slugUnico: slugUnico,
    normalizarVideosDesenho: normalizarVideosDesenho,
    normalizarCamposEditaveis: normalizarCamposEditaveis,
    validarFormularioDesenho: validarFormularioDesenho,
    extrairCamposEditaveis: extrairCamposEditaveis,
    diferencaDeCampos: diferencaDeCampos,
    normalizarDesenhoAdicionado: normalizarDesenhoAdicionado,
    normalizarEdicoes: normalizarEdicoes,
    aplicarEdicoes: aplicarEdicoes,
    edicoesDeCatalogoImportado: edicoesDeCatalogoImportado,
    catalogoParaExportar: catalogoParaExportar,
    chaveEpisodio: chaveEpisodio,
    normalizarLinksEpisodios: normalizarLinksEpisodios,
    linksEpisodiosDeDesenho: linksEpisodiosDeDesenho,
    contarLinksEpisodios: contarLinksEpisodios,
    diferencaLinksEpisodios: diferencaLinksEpisodios,
    aplicarLinksEpisodios: aplicarLinksEpisodios,
    aplicarLinkEpisodioEdicoes: aplicarLinkEpisodioEdicoes,
    episodioCorrespondeBusca: episodioCorrespondeBusca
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

  function lerEdicoes() {
    return normalizarEdicoes(lerJSON(CHAVE_EDICOES, null));
  }
  /* Grava as edições e avisa o app.js para remesclar o catálogo
     (home/busca/ficha refletem sem recarregar a página). */
  function gravarEdicoes(edicoes) {
    gravarJSON(CHAVE_EDICOES, normalizarEdicoes(edicoes));
    try {
      global.dispatchEvent(new CustomEvent("arquivo-nostalgia:edicoes"));
    } catch (e) { /* navegador antigo: vale no próximo carregamento */ }
  }
  api.lerEdicoes = lerEdicoes;
  api.aplicarEdicoesLocais = function (desenhosBase) {
    return aplicarEdicoes(desenhosBase, lerEdicoes());
  };
  /* Para a ficha mostrar o atalho "adicionar vídeo" só com o
     admin desbloqueado nesta sessão. */
  api.adminDesbloqueado = function () {
    try { return global.sessionStorage.getItem(CHAVE_SESSAO) === "1"; }
    catch (e) { return false; }
  };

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

  var AVISO_CATALOGO =
    '<div class="admin-aviso" role="note">' +
    "<strong>Edições só neste navegador:</strong> o que você editar aqui " +
    "(dados, links de vídeo do desenho e link de vídeo de cada episódio) " +
    "vale para a home, a busca e " +
    "as fichas <em>neste aparelho</em>. O visitante público continua vendo " +
    "o catálogo publicado, sem as suas edições. Para publicar: use " +
    "<strong>Exportar catálogo editado</strong>, guarde o JSON e mande " +
    "publicar como novo <code>data/cartoons.json</code>.</div>";

  var estado = {
    modo: "carregando", /* criar | confirmar | desbloquear |
                           trocar-atual | trocar-novo | trocar-confirmar | painel */
    digitado: "",
    pinTemporario: "",
    editandoId: null,
    aba: "videos", /* videos | catalogo */
    dadosBase: null, /* {gerado_em, desenhos} de data/cartoons.json */
    catalogoCarregando: false,
    catalogoErro: "",
    editandoDesenhoId: null,
    desenhoNovo: false,
    buscaEpisodio: "",
    temporadasAbertas: {}, /* "desenhoId:T" -> true (render preguiçoso) */
    episodioAlvo: null, /* {desenhoId, temporada, episodio} via ficha */
    alvoFocado: false,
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

  /* ---------- painel: editar catálogo (overrides locais) ---------- */

  function carregarCatalogoBase() {
    if (estado.dadosBase || estado.catalogoCarregando) return;
    estado.catalogoCarregando = true;
    estado.catalogoErro = "";
    fetch("data/cartoons.json", { cache: "no-cache" })
      .then(function (resposta) {
        if (!resposta.ok) throw new Error("HTTP " + resposta.status);
        return resposta.json();
      })
      .then(function (dados) {
        estado.dadosBase = {
          gerado_em: dados ? dados.gerado_em : null,
          desenhos: dados && Array.isArray(dados.desenhos) ? dados.desenhos : []
        };
        estado.catalogoCarregando = false;
        if (estado.modo === "painel" && estado.aba === "catalogo") {
          renderizar(false);
          focarEpisodioAlvo();
        }
      })
      .catch(function (erro) {
        estado.catalogoCarregando = false;
        estado.catalogoErro = "Não consegui carregar data/cartoons.json (" +
          (erro && erro.message ? erro.message : erro) + ")." +
          (global.location && global.location.protocol === "file:"
            ? " Abrindo via file:// o navegador bloqueia o JSON; sirva a pasta " +
              "com um servidor local ou use a versão publicada."
            : "");
        if (estado.modo === "painel" && estado.aba === "catalogo") renderizar(false);
      });
  }

  function desenhosBase() {
    return estado.dadosBase ? estado.dadosBase.desenhos : [];
  }
  function desenhosMesclados() {
    return aplicarEdicoes(desenhosBase(), lerEdicoes());
  }

  function linhaVideoDesenhoHTML(video, indice) {
    video = video || { titulo: "", url: "" };
    return '<div class="admin-video-linha">' +
      '<label class="sr-only" for="desenho-video-titulo-' + indice + '">Título do vídeo ' + (indice + 1) + "</label>" +
      '<input id="desenho-video-titulo-' + indice + '" data-video-titulo type="text" ' +
        'maxlength="200" autocomplete="off" placeholder="Título do vídeo" ' +
        'value="' + escaparHTML(video.titulo || "") + '">' +
      '<label class="sr-only" for="desenho-video-url-' + indice + '">Link do vídeo ' + (indice + 1) + "</label>" +
      '<input id="desenho-video-url-' + indice + '" data-video-url type="url" ' +
        'inputmode="url" autocomplete="off" ' +
        'placeholder="Link https (YouTube, Vimeo, .mp4…)" ' +
        'value="' + escaparHTML(video.url || "") + '">' +
      '<button type="button" class="btn btn-ghost btn-perigo" ' +
        'data-catalogo-remover-video aria-label="Remover este link de vídeo">Remover</button>' +
      "</div>";
  }

  /* ---------- editor: link de vídeo por episódio ----------
     Temporadas recolhíveis com render preguiçoso: os campos de
     uma temporada só entram no DOM quando ela é aberta (ou
     quando a busca encontra episódios) — desenho com 291
     episódios não renderiza 291 campos de uma vez no celular.
     Salvar é por episódio, na hora, sem recarregar nem perder
     o que foi digitado no resto do editor. */
  var LIMITE_RESULTADOS_EPISODIOS = 60;

  function tituloTemporadaAdmin(temporada) {
    var nome = temporada && typeof temporada.nome_temporada === "string" &&
      temporada.nome_temporada.trim() ? temporada.nome_temporada.trim() : null;
    return temporada && temporada.numero != null
      ? "Temporada " + temporada.numero + (nome ? " — " + nome : "")
      : (nome || "Temporada");
  }

  function linhaEpisodioAdminHTML(desenho, temporada, episodio) {
    var chave = chaveEpisodio(temporada.numero, episodio.numero);
    var url = urlValida(episodio.video_url);
    var nome = episodio.nome_original || "Episódio sem título confirmado";
    var alvo = estado.episodioAlvo &&
      estado.episodioAlvo.desenhoId === desenho.id &&
      Number(estado.episodioAlvo.temporada) === Number(temporada.numero) &&
      Number(estado.episodioAlvo.episodio) === Number(episodio.numero);
    var rotuloEp = "Temporada " + temporada.numero +
      ", episódio " + episodio.numero + " — " + nome;
    return '<div class="admin-episodio-linha' +
        (alvo ? " admin-episodio-alvo" : "") +
        '" data-episodio-linha="' + escaparHTML(chave) + '">' +
      '<p class="admin-episodio-nome">' +
        '<span class="admin-episodio-num">T' + escaparHTML(temporada.numero) +
          "E" + escaparHTML(episodio.numero) + "</span> " +
        escaparHTML(nome) +
        (episodio.nome_traduzido
          ? ' <span class="admin-episodio-traduzido">(' +
            escaparHTML(episodio.nome_traduzido) + ")</span>" : "") +
        (episodio.ano
          ? ' <span class="admin-episodio-ano">' +
            escaparHTML(episodio.ano) + "</span>" : "") +
        ' <span class="admin-selo" data-episodio-selo' +
          (url ? "" : " hidden") + ">com link</span>" +
      "</p>" +
      '<label class="sr-only" for="episodio-url-' + escaparHTML(chave) +
        '">Link do vídeo de ' + escaparHTML(rotuloEp) + "</label>" +
      '<input id="episodio-url-' + escaparHTML(chave) +
        '" data-episodio-url type="url" inputmode="url" autocomplete="off" ' +
        'placeholder="Cole o link do YouTube/Vimeo/MP4 deste episódio" ' +
        'value="' + escaparHTML(url || "") + '">' +
      '<div class="admin-episodio-acoes">' +
        '<button type="button" class="btn" data-episodio-salvar="' +
          escaparHTML(chave) + '" aria-label="Salvar link do vídeo de ' +
          escaparHTML(rotuloEp) + '">Salvar link</button>' +
        '<button type="button" class="btn btn-ghost btn-perigo" ' +
          'data-episodio-limpar="' + escaparHTML(chave) + '"' +
          (url ? "" : " hidden") +
          ' aria-label="Limpar link do vídeo de ' +
          escaparHTML(rotuloEp) + '">Limpar link</button>' +
      "</div>" +
      '<p class="admin-episodio-msg" data-episodio-msg role="status" hidden></p>' +
      "</div>";
  }

  function episodiosOrdenados(temporada) {
    return (Array.isArray(temporada.episodios) ? temporada.episodios : [])
      .slice()
      .sort(function (a, b) { return (a.numero || 0) - (b.numero || 0); });
  }

  function corpoTemporadaAdminHTML(desenho, temporada) {
    var episodios = episodiosOrdenados(temporada);
    if (!episodios.length) {
      return '<p class="empty-state season-empty">' +
        "Nenhum episódio catalogado nesta temporada.</p>";
    }
    return episodios.map(function (episodio) {
      return linhaEpisodioAdminHTML(desenho, temporada, episodio);
    }).join("");
  }

  function resultadosBuscaEpisodiosHTML(desenho, termo) {
    var encontrados = [];
    (Array.isArray(desenho.temporadas) ? desenho.temporadas : [])
      .forEach(function (temporada) {
        episodiosOrdenados(temporada).forEach(function (episodio) {
          if (episodioCorrespondeBusca(temporada, episodio, termo)) {
            encontrados.push({ temporada: temporada, episodio: episodio });
          }
        });
      });
    if (!encontrados.length) {
      return '<p class="empty-state">Nenhum episódio encontrado para “' +
        escaparHTML(termo) + "”. Confira o nome ou limpe a busca.</p>";
    }
    var exibidos = encontrados.slice(0, LIMITE_RESULTADOS_EPISODIOS);
    return '<p class="admin-ajuda admin-editor-ajuda" role="status">' +
        encontrados.length + " episódio(s) encontrado(s)" +
        (encontrados.length > exibidos.length
          ? " — mostrando os primeiros " + exibidos.length +
            "; refine a busca para ver os demais" : "") + ".</p>" +
      exibidos.map(function (item) {
        return linhaEpisodioAdminHTML(desenho, item.temporada, item.episodio);
      }).join("");
  }

  function secaoEpisodiosHTML(desenho) {
    var cabecalho = '<h3 id="admin-episodios-titulo">' +
      "Episódios — links de vídeo</h3>";
    if (!desenho) {
      return cabecalho +
        '<p class="admin-ajuda admin-editor-ajuda">Salve o desenho novo ' +
        "primeiro; os episódios catalogados dele ganham campo de link aqui.</p>";
    }
    var temporadas = (Array.isArray(desenho.temporadas)
      ? desenho.temporadas : []).slice()
      .sort(function (a, b) { return (a.numero || 0) - (b.numero || 0); });
    if (!temporadas.length) {
      return cabecalho +
        '<p class="admin-ajuda admin-editor-ajuda">Este desenho ainda não ' +
        "tem temporadas/episódios catalogados, então não há episódio para " +
        "receber link.</p>";
    }
    var totalEpisodios = temporadas.reduce(function (total, t) {
      return total + (Array.isArray(t.episodios) ? t.episodios.length : 0);
    }, 0);
    var comLink = contarLinksEpisodios(desenho);
    var buscando = Boolean(estado.buscaEpisodio.trim());

    var html = '<div id="admin-episodios-secao">' + cabecalho +
      '<p class="admin-ajuda admin-editor-ajuda">Cole o link do vídeo ' +
      "<strong>de cada episódio</strong> (YouTube, Vimeo ou .mp4/.webm) e " +
      "toque em <strong>Salvar link</strong> na linha dele — salva na hora, " +
      "só neste navegador. Na ficha, o episódio ganha o botão " +
      "“▶ Assistir”. <span data-episodios-contador>" + comLink + " de " +
      totalEpisodios + " episódio(s) com link.</span></p>" +
      '<label for="admin-busca-episodio">Buscar episódio pelo nome</label>' +
      '<input id="admin-busca-episodio" type="search" autocomplete="off" ' +
        'placeholder="Ex.: Monkey See, Doggie Do" ' +
        'value="' + escaparHTML(estado.buscaEpisodio) + '">' +
      '<div data-episodios-resultados>' +
        (buscando
          ? resultadosBuscaEpisodiosHTML(desenho, estado.buscaEpisodio) : "") +
      "</div>" +
      '<div data-episodios-temporadas' + (buscando ? " hidden" : "") + ">";

    temporadas.forEach(function (temporada) {
      var chaveAberta = desenho.id + ":" + temporada.numero;
      var aberta = Boolean(estado.temporadasAbertas[chaveAberta]) ||
        Boolean(estado.episodioAlvo &&
          estado.episodioAlvo.desenhoId === desenho.id &&
          Number(estado.episodioAlvo.temporada) === Number(temporada.numero));
      var episodios = episodiosOrdenados(temporada);
      var comLinkTemporada = episodios.filter(function (ep) {
        return urlValida(ep.video_url);
      }).length;
      html += '<details class="season admin-temporada" ' +
          'data-temporada-numero="' + escaparHTML(temporada.numero) + '"' +
          (aberta ? " open" : "") + ">" +
        '<summary class="season-head">' +
          '<span class="season-title">' +
            escaparHTML(tituloTemporadaAdmin(temporada)) + "</span>" +
          '<span class="season-count">' + episodios.length +
            (episodios.length === 1 ? " episódio" : " episódios") +
            ' · <span data-temporada-com-link>' + comLinkTemporada +
            " com link</span></span>" +
        "</summary>" +
        '<div class="admin-temporada-corpo" data-temporada-corpo="' +
          escaparHTML(temporada.numero) + '">' +
          (aberta ? corpoTemporadaAdminHTML(desenho, temporada) : "") +
        "</div></details>";
    });

    return html + "</div></div>";
  }

  function editorDesenhoHTML() {
    var novo = estado.desenhoNovo;
    var desenho = null;
    if (!novo && estado.editandoDesenhoId) {
      desenho = desenhosMesclados().filter(function (d) {
        return d.id === estado.editandoDesenhoId;
      })[0] || null;
      if (!desenho) return "";
    }
    var campos = desenho ? extrairCamposEditaveis(desenho)
      : { titulo_brasil: "", titulo_original: null, ano_estreia: null,
          pais: null, estudio: null, emissoras_brasil: [],
          decada_popularidade: null, sinopse: null, destaque: false,
          videos: [] };
    var edicoes = lerEdicoes();
    var ehAdicionado = Boolean(desenho && desenho._adicionadoLocal);
    var temOverride = Boolean(desenho && edicoes.overrides[desenho.id]);

    function campoTexto(id, rotulo, valor, extras) {
      return '<label for="' + id + '">' + rotulo + "</label>" +
        '<input id="' + id + '" type="text" autocomplete="off" ' + (extras || "") +
        ' value="' + escaparHTML(valor == null ? "" : valor) + '">';
    }
    function opcaoDecada(valor, rotulo) {
      return '<option value="' + valor + '"' +
        (String(campos.decada_popularidade || "") === valor ? " selected" : "") +
        ">" + rotulo + "</option>";
    }

    return '<form id="admin-form-desenho" class="admin-form admin-editor">' +
      "<h2>" + (novo ? "Adicionar desenho novo"
        : "Editar: " + escaparHTML(campos.titulo_brasil)) + "</h2>" +
      (desenho
        ? '<p class="admin-ajuda admin-editor-id">id: <code>' +
          escaparHTML(desenho.id) + "</code>" +
          (ehAdicionado ? " · desenho adicionado localmente"
            : temOverride ? " · com edição local" : " · catálogo publicado") +
          "</p>"
        : '<p class="admin-ajuda admin-editor-id">O id (endereço da ficha) é gerado do título ao salvar.</p>') +
      (desenho && Array.isArray(desenho.temporadas) && desenho.temporadas.length
        ? '<div class="admin-form-acoes">' +
          '<button type="button" class="btn" data-catalogo-acao="ir-episodios">' +
          "▶ Links de vídeo dos episódios (" +
          contarLinksEpisodios(desenho) + " com link)</button></div>"
        : "") +
      campoTexto("desenho-titulo-brasil", "Título no Brasil *",
        campos.titulo_brasil, 'required maxlength="200"') +
      campoTexto("desenho-titulo-original", "Título original",
        campos.titulo_original, 'maxlength="200"') +
      '<label for="desenho-ano">Ano de estreia</label>' +
      '<input id="desenho-ano" type="number" inputmode="numeric" min="1900" max="2100" step="1" ' +
        'placeholder="Ex.: 1985 (vazio = não confirmado)" ' +
        'value="' + escaparHTML(campos.ano_estreia == null ? "" : campos.ano_estreia) + '">' +
      campoTexto("desenho-pais", "País de origem", campos.pais, 'maxlength="80"') +
      campoTexto("desenho-estudio", "Estúdio", campos.estudio, 'maxlength="120"') +
      campoTexto("desenho-emissoras", "Emissoras no Brasil (separadas por vírgula)",
        (campos.emissoras_brasil || []).join(", "),
        'placeholder="Ex.: TV Globo, SBT"') +
      '<label for="desenho-decada">Década de popularidade no Brasil</label>' +
      '<select id="desenho-decada">' +
        opcaoDecada("", "Não confirmada") +
        opcaoDecada("1980", "Anos 80") +
        opcaoDecada("1990", "Anos 90") +
        opcaoDecada("2000", "Anos 2000") +
      "</select>" +
      '<label for="desenho-sinopse">Sinopse</label>' +
      '<textarea id="desenho-sinopse" rows="4" maxlength="2000" ' +
        'placeholder="Sinopse curta do desenho">' +
        escaparHTML(campos.sinopse || "") + "</textarea>" +
      '<label class="admin-checkbox" for="desenho-destaque">' +
        '<input id="desenho-destaque" type="checkbox"' +
          (campos.destaque ? " checked" : "") + "> Destaque na página inicial</label>" +

      "<h3>Links de vídeo do desenho (geral)</h3>" +
      '<p class="admin-ajuda admin-editor-ajuda">Seus vídeos pessoais ou do YouTube/Vimeo/MP4 ' +
      "do desenho como um todo. Aparecem na ficha, na seção “Vídeos”, com play " +
      "aqui mesmo. Para link <strong>por episódio</strong>, use a seção " +
      "“Episódios — links de vídeo” logo abaixo.</p>" +
      '<div id="desenho-videos-linhas">' +
        (campos.videos && campos.videos.length
          ? campos.videos.map(linhaVideoDesenhoHTML).join("")
          : linhaVideoDesenhoHTML(null, 0)) +
      "</div>" +
      '<div class="admin-form-acoes">' +
        '<button type="button" class="btn btn-ghost" data-catalogo-acao="adicionar-video">＋ Adicionar link de vídeo</button>' +
      "</div>" +

      secaoEpisodiosHTML(desenho) +

      '<div class="admin-form-acoes">' +
        '<button type="submit" class="btn">' +
          (novo ? "Adicionar desenho" : "Salvar edição") + "</button>" +
        '<button type="button" class="btn btn-ghost" data-catalogo-acao="cancelar">Cancelar</button>' +
        (temOverride
          ? '<button type="button" class="btn btn-ghost" data-catalogo-acao="restaurar">Restaurar original</button>'
          : "") +
        (ehAdicionado
          ? '<button type="button" class="btn btn-ghost btn-perigo" data-catalogo-acao="excluir-desenho">Excluir desenho</button>'
          : "") +
      "</div>" +
      "</form>";
  }

  function catalogoHTML() {
    var edicoes = lerEdicoes();
    var totalEditados = Object.keys(edicoes.overrides).length;
    var totalAdicionados = edicoes.adicionados.length;
    var html = AVISO_CATALOGO;

    if (estado.catalogoCarregando) {
      return html + '<p class="empty-state" role="status">Carregando catálogo…</p>';
    }
    if (estado.catalogoErro) {
      return html + '<p class="admin-erro" role="alert">' +
        escaparHTML(estado.catalogoErro) + "</p>";
    }
    if (!estado.dadosBase) {
      return html + '<p class="empty-state" role="status">Carregando catálogo…</p>';
    }

    var desenhos = desenhosMesclados().slice().sort(function (a, b) {
      return String(a.titulo_brasil || "").localeCompare(
        String(b.titulo_brasil || ""), "pt-BR");
    });

    html += '<div class="admin-form-acoes admin-catalogo-ferramentas">' +
      '<button type="button" class="btn" data-catalogo-acao="novo">＋ Adicionar desenho novo</button>' +
      '<button type="button" class="btn btn-ghost" data-catalogo-acao="exportar-catalogo" ' +
        'aria-label="Exportar catálogo editado completo em JSON">⬇ Exportar catálogo editado</button>' +
      '<label class="btn btn-ghost admin-importar-rotulo" for="admin-campo-importar-catalogo">⬆ Importar catálogo JSON</label>' +
      '<input id="admin-campo-importar-catalogo" type="file" accept="application/json,.json" ' +
        'class="sr-only" aria-label="Importar catálogo completo de um arquivo JSON">' +
      ((totalEditados || totalAdicionados)
        ? '<button type="button" class="btn btn-ghost btn-perigo" data-catalogo-acao="apagar-edicoes">Apagar edições locais</button>'
        : "") +
      "</div>" +
      '<p class="admin-ajuda admin-catalogo-resumo" role="status">' +
        desenhos.length + " desenho(s) neste navegador · " +
        totalEditados + " editado(s) localmente · " +
        totalAdicionados + " adicionado(s) localmente.</p>";

    if (estado.desenhoNovo || estado.editandoDesenhoId) {
      html += editorDesenhoHTML();
    }

    html += "<h2>Desenhos do catálogo (" + desenhos.length + ")</h2>" +
      '<ul class="admin-lista">' + desenhos.map(function (desenho) {
        var selos = "";
        if (desenho._adicionadoLocal) selos += '<span class="admin-selo">novo local</span>';
        else if (desenho._editadoLocal) selos += '<span class="admin-selo">editado local</span>';
        var qtdVideos = Array.isArray(desenho.videos) ? desenho.videos.length : 0;
        if (qtdVideos) {
          selos += '<span class="admin-selo">' + qtdVideos +
            (qtdVideos === 1 ? " vídeo" : " vídeos") + "</span>";
        }
        var qtdEpisodiosComLink = contarLinksEpisodios(desenho);
        if (qtdEpisodiosComLink) {
          selos += '<span class="admin-selo">' + qtdEpisodiosComLink +
            (qtdEpisodiosComLink === 1
              ? " episódio com link" : " episódios com link") + "</span>";
        }
        return '<li class="admin-video admin-desenho-item">' +
          '<div class="admin-video-info">' +
            '<p class="admin-video-titulo">' +
              escaparHTML(desenho.titulo_brasil || desenho.id) + " " + selos + "</p>" +
            '<p class="admin-video-url">' + escaparHTML(desenho.id) +
              (desenho.ano_estreia ? " · " + escaparHTML(desenho.ano_estreia) : "") +
              "</p>" +
          "</div>" +
          '<div class="admin-video-acoes">' +
            '<a class="btn btn-ghost" href="#/desenho/' +
              encodeURIComponent(desenho.id) + '" aria-label="Ver ficha de ' +
              escaparHTML(desenho.titulo_brasil || desenho.id) + '">Ver ficha</a>' +
            '<button type="button" class="btn" data-catalogo-editar="' +
              escaparHTML(desenho.id) + '" aria-label="Editar ' +
              escaparHTML(desenho.titulo_brasil || desenho.id) + '">Editar</button>' +
          "</div></li>";
      }).join("") + "</ul>";
    return html;
  }

  function painelHTML() {
    var videos = lerVideos();
    var editando = estado.editandoId
      ? videos.filter(function (v) { return v.id === estado.editandoId; })[0]
      : null;
    return '<section class="admin-box admin-painel" aria-labelledby="admin-titulo">' +
      '<div class="admin-painel-topo">' +
        '<h1 id="admin-titulo" tabindex="-1">Área administrativa</h1>' +
        '<button type="button" class="btn btn-ghost" data-admin-acao="sair" ' +
          'aria-label="Sair e bloquear a área administrativa">🔒 Sair / bloquear</button>' +
      "</div>" +
      (estado.erro
        ? '<p class="admin-erro" role="alert">' + escaparHTML(estado.erro) + "</p>" : "") +
      (estado.mensagem
        ? '<p class="admin-ok" role="status">' + escaparHTML(estado.mensagem) + "</p>" : "") +

      '<div class="admin-abas" role="tablist" aria-label="Seções da área administrativa">' +
        '<button type="button" role="tab" class="admin-aba' +
          (estado.aba === "videos" ? " admin-aba-ativa" : "") +
          '" aria-selected="' + (estado.aba === "videos") +
          '" data-admin-aba="videos">Meus vídeos pessoais</button>' +
        '<button type="button" role="tab" class="admin-aba' +
          (estado.aba === "catalogo" ? " admin-aba-ativa" : "") +
          '" aria-selected="' + (estado.aba === "catalogo") +
          '" data-admin-aba="catalogo">Editar catálogo</button>' +
      "</div>" +

      (estado.aba === "catalogo" ? catalogoHTML() :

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
      "</div>") +

      '<div class="admin-ferramentas">' +
        "<h2>Segurança</h2>" +
        '<div class="admin-form-acoes">' +
          '<button type="button" class="btn btn-ghost" data-admin-acao="trocar-pin">Trocar PIN</button>' +
          '<button type="button" class="btn btn-ghost btn-perigo" data-admin-acao="redefinir">' +
            "Redefinir tudo (apagar PIN, links e edições)</button>" +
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
    if (modo === "painel" && estado.aba === "catalogo") carregarCatalogoBase();
    renderizar(!estado.episodioAlvo);
    focarEpisodioAlvo();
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

  /* ---------- ações da aba Editar catálogo ---------- */

  function baixarJSON(nomeArquivo, dados) {
    var blob = new Blob([JSON.stringify(dados, null, 2)],
      { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = nomeArquivo;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportarCatalogo() {
    if (!estado.dadosBase) return;
    var hoje = new Date().toISOString().slice(0, 10);
    var catalogo = catalogoParaExportar(estado.dadosBase, lerEdicoes(), hoje);
    baixarJSON("cartoons.json", catalogo);
    estado.erro = "";
    estado.mensagem = "Catálogo editado exportado (" + catalogo.desenhos.length +
      " desenho(s)). Para valer para o visitante público, mande publicar " +
      "este arquivo como data/cartoons.json.";
    renderizar(false);
  }

  function importarCatalogo(arquivo) {
    if (!estado.dadosBase) return;
    arquivo.text().then(function (texto) {
      var dados = JSON.parse(texto);
      var itens = Array.isArray(dados) ? dados
        : (dados && Array.isArray(dados.desenhos) ? dados.desenhos : null);
      if (!itens) throw new Error("formato");
      if (!global.confirm("Importar este catálogo substitui TODAS as edições " +
          "locais atuais (editados e adicionados) neste navegador. Continuar?")) {
        return;
      }
      var resultado = edicoesDeCatalogoImportado(desenhosBase(), itens);
      gravarEdicoes(resultado.edicoes);
      estado.editandoDesenhoId = null;
      estado.desenhoNovo = false;
      estado.erro = "";
      estado.mensagem = "Catálogo importado: " + resultado.relatorio.editados +
        " desenho(s) com edição local, " + resultado.relatorio.adicionados +
        " adicionado(s), " + resultado.relatorio.ignorados + " ignorado(s). " +
        "Desenho do catálogo base ausente no arquivo não foi apagado.";
      renderizar(false);
    }).catch(function () {
      estado.mensagem = "";
      estado.erro = "Não consegui importar: o arquivo não é um JSON de " +
        "catálogo válido (esperado {\"desenhos\": [...]}).";
      renderizar(false);
    });
  }

  function lerFormularioDesenho() {
    function valor(id) {
      var campo = document.getElementById(id);
      return campo ? campo.value : "";
    }
    var videos = [];
    document.querySelectorAll("#desenho-videos-linhas .admin-video-linha")
      .forEach(function (linha) {
        videos.push({
          titulo: linha.querySelector("[data-video-titulo]").value,
          url: linha.querySelector("[data-video-url]").value
        });
      });
    return {
      titulo_brasil: valor("desenho-titulo-brasil"),
      titulo_original: valor("desenho-titulo-original"),
      ano_estreia: valor("desenho-ano"),
      pais: valor("desenho-pais"),
      estudio: valor("desenho-estudio"),
      emissoras_brasil: valor("desenho-emissoras"),
      decada_popularidade: valor("desenho-decada"),
      sinopse: valor("desenho-sinopse"),
      destaque: document.getElementById("desenho-destaque").checked,
      videos: videos
    };
  }

  function salvarDesenho() {
    var resultado = validarFormularioDesenho(lerFormularioDesenho());
    if (resultado.erros.length) {
      /* Sem renderizar: o formulário mantém o que foi digitado. */
      estado.mensagem = "";
      estado.erro = resultado.erros.join(" ");
      var caixa = document.querySelector(".admin-painel .admin-erro");
      if (!caixa) {
        caixa = document.createElement("p");
        caixa.className = "admin-erro";
        caixa.setAttribute("role", "alert");
        var form = document.getElementById("admin-form-desenho");
        if (form) form.parentNode.insertBefore(caixa, form);
      }
      caixa.textContent = estado.erro;
      caixa.scrollIntoView({ block: "center" });
      return;
    }
    var campos = resultado.campos;
    var edicoes = lerEdicoes();

    if (estado.desenhoNovo) {
      var ids = desenhosMesclados().map(function (d) { return d.id; });
      var novo = normalizarDesenhoAdicionado(
        Object.assign({ id: slugUnico(campos.titulo_brasil, ids) }, campos));
      edicoes.adicionados.push(novo);
      gravarEdicoes(edicoes);
      estado.desenhoNovo = false;
      estado.editandoDesenhoId = novo.id;
      estado.mensagem = '"' + novo.titulo_brasil + '" adicionado localmente. ' +
        "Ele já aparece na home/busca/ficha deste navegador.";
    } else {
      var id = estado.editandoDesenhoId;
      var indiceAdicionado = -1;
      edicoes.adicionados.forEach(function (d, i) {
        if (d.id === id) indiceAdicionado = i;
      });
      if (indiceAdicionado !== -1) {
        var atual = edicoes.adicionados[indiceAdicionado];
        Object.keys(campos).forEach(function (campo) { atual[campo] = campos[campo]; });
        edicoes.adicionados[indiceAdicionado] =
          normalizarDesenhoAdicionado(atual);
        estado.mensagem = '"' + campos.titulo_brasil + '" atualizado localmente.';
      } else {
        var base = desenhosBase().filter(function (d) { return d.id === id; })[0];
        if (!base) return;
        var diff = diferencaDeCampos(base, campos);
        /* Links por episódio são salvos à parte, linha a linha:
           salvar o desenho nunca apaga o que já foi salvo neles. */
        var overrideAtual = edicoes.overrides[id];
        if (overrideAtual && overrideAtual.episodios_video) {
          diff.episodios_video = overrideAtual.episodios_video;
        }
        if (Object.keys(diff).length) {
          edicoes.overrides[id] = diff;
          estado.mensagem = '"' + campos.titulo_brasil +
            '" editado localmente (só neste navegador).';
        } else {
          delete edicoes.overrides[id];
          estado.mensagem = '"' + campos.titulo_brasil +
            '" está igual ao catálogo publicado; edição local removida.';
        }
      }
      gravarEdicoes(edicoes);
    }
    estado.erro = "";
    renderizar(false);
  }

  /* Salva/limpa o link de um episódio sem renderizar de novo:
     atualiza só a linha (selo, botão limpar, mensagem) e os
     contadores — o resto do editor mantém o que foi digitado. */
  function mensagemLinhaEpisodio(linha, texto, ehErro) {
    if (!linha || !linha.querySelector) return;
    var msg = linha.querySelector("[data-episodio-msg]");
    if (!msg) return;
    msg.textContent = texto;
    msg.hidden = !texto;
    msg.className = "admin-episodio-msg" + (ehErro ? " admin-episodio-msg-erro" : "");
  }

  function atualizarContadoresEpisodios() {
    var desenho = desenhosMesclados().filter(function (d) {
      return d.id === estado.editandoDesenhoId;
    })[0];
    if (!desenho) return;
    var total = (Array.isArray(desenho.temporadas) ? desenho.temporadas : [])
      .reduce(function (soma, t) {
        return soma + (Array.isArray(t.episodios) ? t.episodios.length : 0);
      }, 0);
    var contador = document.querySelector("[data-episodios-contador]");
    if (contador) {
      contador.textContent = contarLinksEpisodios(desenho) + " de " +
        total + " episódio(s) com link.";
    }
    document.querySelectorAll("[data-temporada-numero]").forEach(
      function (details) {
        var numero = Number(details.getAttribute("data-temporada-numero"));
        var temporada = (desenho.temporadas || []).filter(function (t) {
          return Number(t.numero) === numero;
        })[0];
        var selo = details.querySelector("[data-temporada-com-link]");
        if (temporada && selo) {
          selo.textContent = episodiosOrdenados(temporada).filter(
            function (ep) { return urlValida(ep.video_url); }).length +
            " com link";
        }
      });
  }

  function salvarLinkEpisodio(chave, linha, limpar) {
    var desenhoId = estado.editandoDesenhoId;
    if (!desenhoId || !linha) return;
    var campo = linha.querySelector("[data-episodio-url]");
    var valor = limpar ? null : (campo ? campo.value : "");
    if (!limpar && !(valor && valor.trim())) {
      mensagemLinhaEpisodio(linha,
        "Cole o link do vídeo deste episódio e toque em Salvar link. " +
        "Para tirar um link já salvo, use Limpar link.", true);
      if (campo) campo.focus();
      return;
    }
    var resultado = aplicarLinkEpisodioEdicoes(
      lerEdicoes(), desenhosBase(), desenhoId, chave, valor);
    if (!resultado.ok) {
      mensagemLinhaEpisodio(linha, resultado.erro, true);
      if (campo) campo.focus();
      return;
    }
    gravarEdicoes(resultado.edicoes);
    var urlSalva = limpar ? null : urlValida(valor);
    if (campo) campo.value = urlSalva || "";
    var selo = linha.querySelector("[data-episodio-selo]");
    if (selo) selo.hidden = !urlSalva;
    var botaoLimpar = linha.querySelector("[data-episodio-limpar]");
    if (botaoLimpar) botaoLimpar.hidden = !urlSalva;
    mensagemLinhaEpisodio(linha, limpar
      ? "Link removido deste episódio (só neste navegador)."
      : "Link salvo neste navegador. Na ficha, este episódio já " +
        "mostra o botão ▶ Assistir.", false);
    atualizarContadoresEpisodios();
  }

  /* Veio da ficha ("＋ adicionar vídeo"): rola até a linha do
     episódio e foca o campo de link, uma única vez. */
  function focarEpisodioAlvo() {
    if (!estado.episodioAlvo || estado.alvoFocado ||
        estado.modo !== "painel") return;
    var chave = chaveEpisodio(estado.episodioAlvo.temporada,
      estado.episodioAlvo.episodio);
    if (!chave) return;
    var campo = document.querySelector(
      '[data-episodio-linha="' + chave + '"] [data-episodio-url]');
    if (!campo) return; /* catálogo ainda carregando: tenta depois */
    estado.alvoFocado = true;
    campo.scrollIntoView({ block: "center" });
    campo.focus({ preventScroll: true });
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

      var aba = evento.target.closest
        ? evento.target.closest("[data-admin-aba]") : null;
      if (aba) {
        estado.aba = aba.getAttribute("data-admin-aba");
        estado.erro = ""; estado.mensagem = "";
        if (estado.aba === "catalogo") carregarCatalogoBase();
        renderizar(false);
        return;
      }

      var editarDesenho = evento.target.closest
        ? evento.target.closest("[data-catalogo-editar]") : null;
      if (editarDesenho) {
        estado.editandoDesenhoId = editarDesenho.getAttribute("data-catalogo-editar");
        estado.desenhoNovo = false;
        estado.buscaEpisodio = "";
        estado.episodioAlvo = null;
        estado.erro = ""; estado.mensagem = "";
        renderizar(false);
        var campoTitulo = document.getElementById("desenho-titulo-brasil");
        if (campoTitulo) {
          campoTitulo.scrollIntoView({ block: "center" });
          campoTitulo.focus({ preventScroll: true });
        }
        return;
      }

      var salvarEpisodio = evento.target.closest
        ? evento.target.closest("[data-episodio-salvar]") : null;
      if (salvarEpisodio) {
        salvarLinkEpisodio(
          salvarEpisodio.getAttribute("data-episodio-salvar"),
          salvarEpisodio.closest("[data-episodio-linha]"), false);
        return;
      }

      var limparEpisodio = evento.target.closest
        ? evento.target.closest("[data-episodio-limpar]") : null;
      if (limparEpisodio) {
        salvarLinkEpisodio(
          limparEpisodio.getAttribute("data-episodio-limpar"),
          limparEpisodio.closest("[data-episodio-linha]"), true);
        return;
      }

      var removerVideo = evento.target.closest
        ? evento.target.closest("[data-catalogo-remover-video]") : null;
      if (removerVideo) {
        var linha = removerVideo.closest(".admin-video-linha");
        var linhas = document.querySelectorAll(
          "#desenho-videos-linhas .admin-video-linha");
        if (linha && linhas.length > 1) linha.remove();
        else if (linha) {
          linha.querySelector("[data-video-titulo]").value = "";
          linha.querySelector("[data-video-url]").value = "";
        }
        return;
      }

      var acaoCatalogo = evento.target.closest
        ? evento.target.closest("[data-catalogo-acao]") : null;
      if (acaoCatalogo) {
        var nomeCatalogo = acaoCatalogo.getAttribute("data-catalogo-acao");
        estado.erro = "";
        if (nomeCatalogo === "ir-episodios") {
          var secao = document.getElementById("admin-episodios-secao");
          if (secao) secao.scrollIntoView({ block: "start" });
          var busca = document.getElementById("admin-busca-episodio");
          if (busca) busca.focus({ preventScroll: true });
        } else if (nomeCatalogo === "novo") {
          estado.desenhoNovo = true;
          estado.editandoDesenhoId = null;
          estado.buscaEpisodio = "";
          estado.episodioAlvo = null;
          estado.mensagem = "";
          renderizar(false);
          var campoNovo = document.getElementById("desenho-titulo-brasil");
          if (campoNovo) campoNovo.focus();
        } else if (nomeCatalogo === "cancelar") {
          estado.desenhoNovo = false;
          estado.editandoDesenhoId = null;
          estado.buscaEpisodio = "";
          estado.episodioAlvo = null;
          estado.mensagem = "";
          renderizar(false);
        } else if (nomeCatalogo === "adicionar-video") {
          var caixaLinhas = document.getElementById("desenho-videos-linhas");
          if (caixaLinhas) {
            var indice = caixaLinhas.querySelectorAll(".admin-video-linha").length;
            caixaLinhas.insertAdjacentHTML("beforeend",
              linhaVideoDesenhoHTML(null, indice));
            var novoTitulo = caixaLinhas.querySelector(
              ".admin-video-linha:last-child [data-video-titulo]");
            if (novoTitulo) novoTitulo.focus();
          }
        } else if (nomeCatalogo === "restaurar") {
          var edicoesRestaurar = lerEdicoes();
          delete edicoesRestaurar.overrides[estado.editandoDesenhoId];
          gravarEdicoes(edicoesRestaurar);
          estado.mensagem = "Edição local apagada: desenho restaurado ao " +
            "catálogo publicado neste navegador.";
          renderizar(false);
        } else if (nomeCatalogo === "excluir-desenho") {
          var idExcluirDesenho = estado.editandoDesenhoId;
          var alvoDesenho = desenhosMesclados().filter(function (d) {
            return d.id === idExcluirDesenho;
          })[0];
          if (!alvoDesenho) return;
          if (!global.confirm('Excluir "' +
              (alvoDesenho.titulo_brasil || idExcluirDesenho) +
              '" (desenho adicionado localmente) deste navegador?')) return;
          var edicoesExcluir = lerEdicoes();
          edicoesExcluir.adicionados = edicoesExcluir.adicionados
            .filter(function (d) { return d.id !== idExcluirDesenho; });
          gravarEdicoes(edicoesExcluir);
          estado.editandoDesenhoId = null;
          estado.mensagem = "Desenho adicionado localmente excluído.";
          renderizar(false);
        } else if (nomeCatalogo === "exportar-catalogo") {
          exportarCatalogo();
        } else if (nomeCatalogo === "apagar-edicoes") {
          if (!global.confirm("Apagar TODAS as edições locais do catálogo " +
              "(desenhos editados e adicionados) neste navegador? " +
              "O catálogo publicado volta a valer aqui. Não dá para desfazer.")) return;
          try { global.localStorage.removeItem(CHAVE_EDICOES); }
          catch (e) { /* segue e avisa o app */ }
          gravarEdicoes({ versao: 1, overrides: {}, adicionados: [] });
          estado.editandoDesenhoId = null;
          estado.desenhoNovo = false;
          estado.mensagem = "Edições locais apagadas. Este navegador voltou " +
            "ao catálogo publicado.";
          renderizar(false);
        }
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
        if (!global.confirm("Redefinir tudo? Isso apaga o PIN, TODOS os " +
            "links salvos e TODAS as edições locais do catálogo neste " +
            "aparelho. Não dá para desfazer.")) return;
        try {
          global.localStorage.removeItem(CHAVE_PIN);
          global.localStorage.removeItem(CHAVE_VIDEOS);
          global.localStorage.removeItem(CHAVE_EDICOES);
        } catch (e) { /* segue para a tela de criação */ }
        try {
          global.dispatchEvent(new CustomEvent("arquivo-nostalgia:edicoes"));
        } catch (e) { /* vale no próximo carregamento */ }
        estado.editandoDesenhoId = null;
        estado.desenhoNovo = false;
        marcarDesbloqueado(false);
        estado.editandoId = null;
        irPara("criar", "Tudo apagado neste aparelho. Crie um novo PIN.");
      }
    });

    alvo.addEventListener("submit", function (evento) {
      if (evento.target.id === "admin-form-desenho") {
        evento.preventDefault();
        salvarDesenho();
        return;
      }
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
      if (evento.target.id === "admin-campo-importar-catalogo" &&
          evento.target.files && evento.target.files[0]) {
        importarCatalogo(evento.target.files[0]);
        evento.target.value = "";
      }
    });

    /* Busca de episódio: atualiza só os resultados (sem
       renderizar a página e perder o foco do campo). */
    alvo.addEventListener("input", function (evento) {
      if (evento.target.id !== "admin-busca-episodio") return;
      estado.buscaEpisodio = evento.target.value;
      var desenho = desenhosMesclados().filter(function (d) {
        return d.id === estado.editandoDesenhoId;
      })[0];
      var resultados = document.querySelector("[data-episodios-resultados]");
      var temporadas = document.querySelector("[data-episodios-temporadas]");
      var buscando = Boolean(estado.buscaEpisodio.trim());
      if (resultados) {
        resultados.innerHTML = buscando && desenho
          ? resultadosBuscaEpisodiosHTML(desenho, estado.buscaEpisodio) : "";
      }
      if (temporadas) temporadas.hidden = buscando;
    });

    /* Temporada aberta pela primeira vez: renderiza os campos
       dela só agora (preguiçoso) e lembra que ficou aberta. */
    alvo.addEventListener("toggle", function (evento) {
      var details = evento.target;
      if (!details || !details.getAttribute ||
          !details.hasAttribute("data-temporada-numero")) return;
      var numero = details.getAttribute("data-temporada-numero");
      if (estado.editandoDesenhoId) {
        estado.temporadasAbertas[estado.editandoDesenhoId + ":" + numero] =
          Boolean(details.open);
      }
      if (!details.open) return;
      var corpo = details.querySelector("[data-temporada-corpo]");
      if (!corpo || corpo.innerHTML.trim()) return;
      var desenho = desenhosMesclados().filter(function (d) {
        return d.id === estado.editandoDesenhoId;
      })[0];
      var temporada = desenho && (desenho.temporadas || []).filter(
        function (t) { return Number(t.numero) === Number(numero); })[0];
      if (desenho && temporada) {
        corpo.innerHTML = corpoTemporadaAdminHTML(desenho, temporada);
      }
    }, true);

    /* Enter no campo do episódio salva aquela linha (não o
       formulário inteiro do desenho). */
    alvo.addEventListener("keydown", function (evento) {
      if (evento.key !== "Enter" || !evento.target.hasAttribute ||
          !evento.target.hasAttribute("data-episodio-url")) return;
      evento.preventDefault();
      var linha = evento.target.closest("[data-episodio-linha]");
      if (linha) {
        salvarLinkEpisodio(linha.getAttribute("data-episodio-linha"),
          linha, false);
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

  /* Chamado pelo roteador (app.js) ao abrir #/admin — ou
     #/admin/<desenhoId>/<temporada>/<episodio>, vindo do
     atalho "＋ adicionar vídeo" da ficha: abre direto no
     editor do desenho, na temporada/episódio certos (depois
     do PIN, se estiver bloqueado). */
  api.mostrar = function (alvo) {
    estado.erro = "";
    estado.mensagem = "";
    estado.digitado = "";
    estado.pinTemporario = "";
    if (alvo && alvo.desenhoId) {
      estado.aba = "catalogo";
      estado.editandoDesenhoId = alvo.desenhoId;
      estado.desenhoNovo = false;
      estado.buscaEpisodio = "";
      estado.alvoFocado = false;
      estado.episodioAlvo = alvo.temporada != null && alvo.episodio != null
        ? { desenhoId: alvo.desenhoId, temporada: Number(alvo.temporada),
            episodio: Number(alvo.episodio) }
        : null;
      if (estado.episodioAlvo) {
        estado.temporadasAbertas[
          alvo.desenhoId + ":" + estado.episodioAlvo.temporada] = true;
      }
    }
    if (!lerPin()) estado.modo = "criar";
    else estado.modo = desbloqueado() ? "painel" : "desbloquear";
    if (estado.modo === "painel" && estado.aba === "catalogo") {
      carregarCatalogoBase();
    }
    renderizar(!estado.episodioAlvo);
    focarEpisodioAlvo();
  };
})(typeof window !== "undefined" ? window : this);
