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
     e ficha deste navegador refletem as edições e os links
     de vídeo de cada desenho, mas o visitante público só vê
     depois que o dono exportar o catálogo mesclado e mandar
     publicar o JSON.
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
    "sinopse", "destaque", "videos"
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
      bruto[campo] = desenho && campo in desenho ? desenho[campo]
        : (campo === "videos" || campo === "emissoras_brasil" ? []
          : campo === "destaque" ? false : null);
    });
    var campos = normalizarCamposEditaveis(bruto);
    /* titulo_brasil ausente no base não pode sumir do diff */
    if (!campos.titulo_brasil && desenho && desenho.titulo_brasil) {
      campos.titulo_brasil = String(desenho.titulo_brasil);
    }
    return campos;
  }

  /* Só os campos que mudaram em relação ao desenho base. */
  function diferencaDeCampos(desenhoBase, camposNovos) {
    var antes = extrairCamposEditaveis(desenhoBase);
    var diff = {};
    CAMPOS_EDITAVEIS.forEach(function (campo) {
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
        var override = edicoes.overrides[copia.id];
        if (override) {
          Object.keys(override).forEach(function (campo) {
            copia[campo] = clonarJSON(override[campo]);
          });
          copia._editadoLocal = true;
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

  function semFlagsLocais(desenho) {
    var copia = clonarJSON(desenho);
    Object.keys(copia).forEach(function (chave) {
      if (chave.charAt(0) === "_") delete copia[chave];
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
    catalogoParaExportar: catalogoParaExportar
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
    "(dados e links de vídeo de cada desenho) vale para a home, a busca e " +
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
        if (estado.modo === "painel" && estado.aba === "catalogo") renderizar(false);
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

      "<h3>Links de vídeo deste desenho</h3>" +
      '<p class="admin-ajuda admin-editor-ajuda">Seus vídeos pessoais ou do YouTube/Vimeo/MP4. ' +
      "Aparecem na ficha do desenho, na seção “Vídeos”, com play aqui mesmo.</p>" +
      '<div id="desenho-videos-linhas">' +
        (campos.videos && campos.videos.length
          ? campos.videos.map(linhaVideoDesenhoHTML).join("")
          : linhaVideoDesenhoHTML(null, 0)) +
      "</div>" +
      '<div class="admin-form-acoes">' +
        '<button type="button" class="btn btn-ghost" data-catalogo-acao="adicionar-video">＋ Adicionar link de vídeo</button>' +
      "</div>" +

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
        estado.erro = ""; estado.mensagem = "";
        renderizar(false);
        var campoTitulo = document.getElementById("desenho-titulo-brasil");
        if (campoTitulo) {
          campoTitulo.scrollIntoView({ block: "center" });
          campoTitulo.focus({ preventScroll: true });
        }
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
        if (nomeCatalogo === "novo") {
          estado.desenhoNovo = true;
          estado.editandoDesenhoId = null;
          estado.mensagem = "";
          renderizar(false);
          var campoNovo = document.getElementById("desenho-titulo-brasil");
          if (campoNovo) campoNovo.focus();
        } else if (nomeCatalogo === "cancelar") {
          estado.desenhoNovo = false;
          estado.editandoDesenhoId = null;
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
    if (estado.modo === "painel" && estado.aba === "catalogo") {
      carregarCatalogoBase();
    }
    renderizar(true);
  };
})(typeof window !== "undefined" ? window : this);
