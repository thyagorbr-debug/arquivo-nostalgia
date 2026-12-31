/* ============================================================
   ARQUIVO NOSTALGIA — search.js
   Busca instantânea + filtros + ordenação (funções puras).
   Expõe window.ArquivoNostalgia.search.
   ============================================================ */
(function () {
  "use strict";

  var NS = (window.ArquivoNostalgia = window.ArquivoNostalgia || {});

  /* Remove acentos e baixa a caixa: "Cavaleiros" acha "cavaleiros",
     "dragao" acha "Dragão". */
  function normalizar(texto) {
    return String(texto == null ? "" : texto)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  /* Texto pesquisável de um desenho: títulos, década, país,
     emissoras, estúdio, temporadas e nomes de episódios. */
  function textoPesquisavel(desenho) {
    var partes = [
      desenho.titulo_brasil,
      desenho.titulo_original,
      desenho.pais,
      desenho.estudio,
      desenho.ano_estreia,
      desenho.decada_popularidade,
      desenho.decada_popularidade === "1980" || desenho.decada_popularidade === 1980 ? "anos 80" : "",
      desenho.decada_popularidade === "1990" || desenho.decada_popularidade === 1990 ? "anos 90" : desenho.decada_popularidade === "2000" || desenho.decada_popularidade === 2000 ? "anos 2000" : ""
    ];

    if (Array.isArray(desenho.emissoras_brasil)) {
      partes = partes.concat(desenho.emissoras_brasil);
    }

    /* Títulos dos vídeos do desenho (links do dono). */
    if (Array.isArray(desenho.videos)) {
      desenho.videos.forEach(function (video) {
        if (video) partes.push(video.titulo);
      });
    }

    if (Array.isArray(desenho.temporadas)) {
      desenho.temporadas.forEach(function (temporada) {
        partes.push("temporada " + temporada.numero);
        partes.push("season " + temporada.numero);
        if (temporada.nome_temporada) partes.push(temporada.nome_temporada);
        if (Array.isArray(temporada.episodios)) {
          temporada.episodios.forEach(function (episodio) {
            partes.push(episodio.nome_original);
            partes.push(episodio.nome_traduzido);
            partes.push("episodio " + episodio.numero);
            partes.push("temporada " + temporada.numero + " episodio " + episodio.numero);
          });
        }
      });
    }

    return normalizar(partes.filter(Boolean).join(" | "));
  }

  /* Todos os termos da busca precisam aparecer (AND). */
  function correspondeBusca(desenho, termo) {
    var consulta = normalizar(termo);
    if (!consulta) return true;
    var texto = textoPesquisavel(desenho);
    return consulta.split(/\s+/).every(function (palavra) {
      return texto.indexOf(palavra) !== -1;
    });
  }

  function correspondeFiltros(desenho, filtros) {
    if (filtros.decada &&
        String(desenho.decada_popularidade || "") !== String(filtros.decada)) {
      return false;
    }
    if (filtros.pais && normalizar(desenho.pais) !== normalizar(filtros.pais)) {
      return false;
    }
    if (filtros.disponibilidade) {
      var status = (desenho.archive && desenho.archive.status) || "nao_confirmado";
      if (status !== filtros.disponibilidade) return false;
    }
    return true;
  }

  function ordenar(desenhos, criterio) {
    var copia = desenhos.slice();
    if (criterio === "ano-asc" || criterio === "ano-desc") {
      var sinal = criterio === "ano-asc" ? 1 : -1;
      copia.sort(function (a, b) {
        var anoA = a.ano_estreia == null ? null : Number(a.ano_estreia);
        var anoB = b.ano_estreia == null ? null : Number(b.ano_estreia);
        if (anoA === null && anoB === null) return compararTitulo(a, b);
        if (anoA === null) return 1;  /* sem ano confirmado vai para o fim */
        if (anoB === null) return -1;
        return (anoA - anoB) * sinal || compararTitulo(a, b);
      });
    } else {
      copia.sort(compararTitulo);
    }
    return copia;
  }

  function compararTitulo(a, b) {
    return normalizar(a.titulo_brasil || a.titulo_original)
      .localeCompare(normalizar(b.titulo_brasil || b.titulo_original), "pt-BR");
  }

  /* Ponto de entrada: busca + filtros + ordenação. */
  function filtrar(desenhos, opcoes) {
    opcoes = opcoes || {};
    var resultado = desenhos.filter(function (desenho) {
      return correspondeBusca(desenho, opcoes.termo) &&
             correspondeFiltros(desenho, opcoes);
    });
    return ordenar(resultado, opcoes.ordenacao || "titulo");
  }

  /* Países presentes nos dados (para montar o <select>). */
  function paisesDisponiveis(desenhos) {
    var vistos = {};
    desenhos.forEach(function (d) {
      if (d.pais) vistos[d.pais] = true;
    });
    return Object.keys(vistos).sort(function (a, b) {
      return a.localeCompare(b, "pt-BR");
    });
  }

  /* Status de Archive presentes nos dados. */
  function statusDisponiveis(desenhos) {
    var vistos = {};
    desenhos.forEach(function (d) {
      var status = (d.archive && d.archive.status) || "nao_confirmado";
      vistos[status] = true;
    });
    return Object.keys(vistos);
  }

  NS.search = {
    normalizar: normalizar,
    textoPesquisavel: textoPesquisavel,
    correspondeBusca: correspondeBusca,
    filtrar: filtrar,
    ordenar: ordenar,
    paisesDisponiveis: paisesDisponiveis,
    statusDisponiveis: statusDisponiveis
  };
})();
