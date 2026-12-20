// Nome, preço e descrição dos pacotes vêm do servidor (lib/core.js, rota /api/produtos): só mude lá.
// Capas: coloque suas imagens em public/images/ com o id do pacote (starter.jpg, premium.jpg, vip.jpg). Elas aparecem desfocadas como prévia.
const brl = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const el = (tag, attrs = {}, ...filhos) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  n.append(...filhos);
  return n;
};

async function api(metodo, url, corpo) {
  let r;
  try {
    r = await fetch(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: metodo === "POST" ? JSON.stringify(corpo || {}) : undefined });
  } catch { throw new Error("Sem conexão com o servidor. Verifique sua internet."); }
  const d = await r.json().catch(() => null);
  if (!r.ok || !d || d.ok === false) {
    const e = new Error((d && d.erro) || "Não foi possível completar agora. Tente novamente.");
    e.status = r.status;
    throw e;
  }
  return d;
}

document.addEventListener("DOMContentLoaded", async () => {
  const $ = (s) => document.querySelector(s);
  const vistas = { inicio: $("#vista-inicio"), conta: $("#vista-conta"), produto: $("#vista-produto") };
  const areaConta = $("#area-conta");
  let cliente = null, escolhido = null, PRODUTOS = [];

  /* ---------- portão +18 ---------- */
  const gate = $("#gate18");
  let jaConfirmou = false;
  try { jaConfirmou = localStorage.getItem("maior18") === "1"; } catch { /* sem storage: pergunta sempre */ }
  gate.hidden = jaConfirmou;
  $("#gate-sim").addEventListener("click", () => { try { localStorage.setItem("maior18", "1"); } catch { /* ok */ } gate.hidden = true; });

  const ir = (nome) => { for (const [k, v] of Object.entries(vistas)) v.hidden = k !== nome; window.scrollTo({ top: 0 }); };
  const vaiParaPacotes = () => { ir("inicio"); $("#pacotes").scrollIntoView(); };

  /* ---------- topo ---------- */
  function desenharTopo() {
    if (cliente) {
      areaConta.replaceChildren(el("span", { class: "ola" }, "Olá, " + cliente.nome.split(" ")[0]), el("button", { class: "link", type: "button", onclick: sair }, "Sair"));
    } else {
      areaConta.replaceChildren(
        el("button", { class: "link", type: "button", onclick: () => { escolhido = null; abrirConta("entrar"); } }, "Entrar"),
        el("button", { class: "btn btn-p", type: "button", onclick: () => { escolhido = null; abrirConta("criar"); } }, "Cadastrar"));
    }
  }
  async function sair() {
    try { await api("POST", "/api/conta/sair"); } catch { /* sai mesmo assim */ }
    cliente = null; escolhido = null; desenharTopo(); ir("inicio");
  }

  /* ---------- capa (imagem desfocada se existir, senão gradiente) ---------- */
  function capa(p, i, extra) {
    const c = el("div", { class: "capa" });
    const img = el("img", { src: `images/n${(i % 3) + 1}.png`, alt: p.nome, loading: "lazy" });
    img.addEventListener("error", () => img.remove());
    c.prepend(img);
    if (extra && p.tag) c.append(el("span", { class: "faixa" }, p.tag));
    return c;
  }

  /* ---------- pacotes ---------- */
  function desenharPacotes() {
    $("#lista-pacotes").replaceChildren(...PRODUTOS.map((p, i) =>
      el("article", { class: "cartao" + (p.tag === "Recomendado" ? " destaque" : "") },
        capa(p, i, true),
        el("div", { class: "cartao-corpo" },
          el("h3", {}, p.nome), el("p", {}, p.desc),
          el("span", { class: "preco" }, brl(p.centavos / 100)),
          el("button", { class: "btn", type: "button", onclick: () => comprar(p) }, "Quero este")))));
  }
  $("#nav-pacotes").addEventListener("click", (e) => { e.preventDefault(); vaiParaPacotes(); });
  $("#logo").addEventListener("click", (e) => { e.preventDefault(); ir("inicio"); });

  function comprar(p) { escolhido = p; if (cliente) abrirProduto(p); else abrirConta("criar"); }

  /* ---------- cadastro (só nome + e-mail) / entrar (só e-mail) ---------- */
  function campo(id, rotulo, tipo, ac) {
    const input = el("input", { id: "f-" + id, name: id, type: tipo, autocomplete: ac });
    return { input, bloco: el("div", { class: "campo" }, el("label", { for: input.id }, rotulo), input) };
  }

  function formulario(criar) {
    const form = el("form", { class: "form", novalidate: "" });
    const campos = {};
    if (criar) { const n = campo("nome", "Seu nome", "text", "name"); campos.nome = n.input; form.append(n.bloco); }
    const e = campo("email", "Seu e-mail", "email", "email");
    campos.email = e.input; form.append(e.bloco);
    let maior18 = null;
    if (criar) {
      maior18 = el("input", { type: "checkbox", id: "f-18" });
      form.append(el("label", { class: "check", for: "f-18" }, maior18, "Tenho 18 anos ou mais e concordo em comprar conteúdo adulto."));
    }
    const aviso = el("div", { "aria-live": "polite" });
    const botao = el("button", { class: "btn", type: "submit" }, criar ? (escolhido ? "Cadastrar e ir para o pagamento" : "Cadastrar") : "Entrar");
    form.append(aviso, botao);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const corpo = {};
      Object.entries(campos).forEach(([k, i]) => (corpo[k] = i.value));
      if (criar) corpo.maior18 = maior18.checked;
      botao.disabled = true; aviso.replaceChildren();
      try {
        const d = await api("POST", criar ? "/api/conta/criar" : "/api/conta/entrar", corpo);
        cliente = d.cliente; desenharTopo();
        if (escolhido) abrirProduto(escolhido); else vaiParaPacotes();
      } catch (err) {
        aviso.replaceChildren(el("p", { class: "msg erro", role: "alert" }, err.message));
        botao.disabled = false;
      }
    });
    return form;
  }

  function abrirConta(modo, aviso) {
    const criar = modo === "criar";
    vistas.conta.replaceChildren(el("div", { class: "conta" },
      el("aside", { class: "conta-lateral" },
        el("h2", {}, criar ? "Quase lá" : "Que bom te ver de novo"),
        ...(escolhido ? [el("div", { class: "pedindo" }, "Seu pacote", el("strong", {}, escolhido.nome), brl(escolhido.centavos / 100))] : []),
        el("ul", {}, el("li", {}, "Só nome e e-mail, sem senha"), el("li", {}, "Pagamento no Pix, confirmado na hora"), el("li", {}, "Cobrança aparece como “Compra digital”"))),
      el("section", { class: "conta-form" },
        el("h2", {}, criar ? "Cadastro rápido" : "Entrar"),
        el("p", {}, criar ? "Leva 10 segundos." : "Use o e-mail do seu cadastro."),
        ...(aviso ? [el("p", { class: "msg erro", role: "alert" }, aviso)] : []),
        formulario(criar),
        el("p", { class: "troca" }, criar ? "Já tem cadastro? " : "Ainda não tem cadastro? ",
          el("button", { class: "link", type: "button", onclick: () => abrirConta(criar ? "entrar" : "criar") }, criar ? "Entrar" : "Cadastrar")))));
    ir("conta");
    vistas.conta.querySelector("input")?.focus({ preventScroll: true });
  }

  /* ---------- pacote + pagamento Pix ---------- */
  function abrirProduto(p) {
    const i = Math.max(0, PRODUTOS.findIndex((x) => x.id === p.id));
    vistas.produto.replaceChildren(
      el("button", { class: "voltar", type: "button", onclick: vaiParaPacotes }, "← Voltar aos pacotes"),
      el("div", { class: "produto" },
        el("div", { class: "produto-capa" }, capa(p, i, false)),
        el("div", { class: "produto-info" },
          el("h2", {}, p.nome), el("span", { class: "preco" }, brl(p.centavos / 100)),
          el("p", { class: "produto-desc" }, p.desc),
          el("p", { class: "produto-desc" }, "Acesso para: " + cliente.email),
          painelDoPix(p))));
    ir("produto");
  }

  const novoPedidoId = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12));

  function painelDoPix(p) {
    const saida = el("div", { "aria-live": "polite" });
    const btn = el("button", { class: "btn", type: "button" }, `Gerar Pix de ${brl(p.centavos / 100)}`);
    let pedidoId = novoPedidoId(); // mesma chave em tentativas repetidas = nunca cobra duas vezes
    let timer = null;
    const parar = () => { clearInterval(timer); timer = null; };
    const mostrarErro = (m) => saida.replaceChildren(el("p", { class: "msg erro", role: "alert" }, m || "Não foi possível gerar o Pix agora. Tente de novo."));

    const mostrarPago = (entrega) => {
      parar(); btn.hidden = true;
      saida.replaceChildren(el("div", { class: "liberado" },
        el("p", { class: "msg ok" }, "Pagamento confirmado. Seu acesso está liberado."),
        ...(entrega
          ? [el("a", { class: "btn", href: entrega, target: "_blank", rel: "noopener noreferrer" }, "Acessar meu conteúdo"), el("p", { class: "produto-desc" }, "Guarde este link. Ele é só seu.")]
          : [el("p", { class: "produto-desc" }, "Vamos enviar o acesso para " + cliente.email + ".")]),
        el("button", { class: "btn btn-sec", type: "button", onclick: vaiParaPacotes }, "Ver outros pacotes")));
    };

    const mostrarExpirado = () => {
      parar(); pedidoId = novoPedidoId();
      btn.disabled = false; btn.hidden = false; btn.textContent = "Gerar novo Pix";
      saida.replaceChildren(el("p", { class: "msg erro", role: "alert" }, "Este Pix expirou. Gere um novo."));
    };

    function acompanhar(d) {
      const relogio = el("span");
      const situacao = el("p", { class: "pix-situacao" }, "Aguardando pagamento… ", relogio);
      const fim = d.expiraEm ? new Date(d.expiraEm).getTime() : NaN;
      let consultando = false;
      const consultar = async () => {
        if (!saida.isConnected) return parar();
        if (consultando) return;
        consultando = true;
        try {
          const s = await api("GET", "/api/pix/" + encodeURIComponent(d.id));
          if (!saida.isConnected) return parar();
          if (s.pago) mostrarPago(s.entrega); else if (s.status === "expired") mostrarExpirado();
        } catch { /* falha passageira: tenta no próximo ciclo */ } finally { consultando = false; }
      };
      const tic = () => {
        if (!saida.isConnected) return parar();
        if (isNaN(fim)) return;
        const seg = Math.max(0, Math.floor((fim - Date.now()) / 1000));
        relogio.textContent = `(expira em ${String(Math.floor(seg / 60)).padStart(2, "0")}:${String(seg % 60).padStart(2, "0")})`;
        if (seg === 0) consultar();
      };
      tic();
      let ciclos = 0;
      timer = setInterval(() => { tic(); if (++ciclos % 4 === 0) consultar(); }, 1000);
      return situacao;
    }

    btn.onclick = async () => {
      btn.disabled = true; parar(); saida.replaceChildren();
      try {
        const d = await api("POST", "/api/pix", { produto: p.id, pedidoId });
        if (!d.copiaECola) throw new Error("");
        const codigo = el("textarea", { readonly: "", "aria-label": "Pix copia e cola" });
        codigo.value = d.copiaECola;
        const copiar = el("button", { class: "btn btn-sec", type: "button" }, "Copiar código Pix");
        copiar.onclick = async () => {
          try { await navigator.clipboard.writeText(d.copiaECola); } catch { codigo.select(); document.execCommand("copy"); }
          copiar.textContent = "Código copiado!";
        };
        saida.replaceChildren(el("div", { class: "pix-resultado" }, ...(d.qrCode ? [el("img", { src: d.qrCode, alt: "QR Code do Pix" })] : []), codigo, copiar, acompanhar(d)));
        btn.hidden = true;
      } catch (e) {
        if (e.status === 401) { cliente = null; desenharTopo(); escolhido = p; return abrirConta("entrar", "Sua sessão terminou. Entre de novo para continuar."); }
        mostrarErro(e.message); btn.disabled = false;
      }
    };
    return el("div", { class: "pagamento" }, el("h3", {}, "Pagamento por Pix"),
      el("div", {}, el("p", {}, "Gere o código e pague no app do seu banco, pelo QR Code ou pelo copia e cola."), btn, saida));
  }

  /* ---------- início ---------- */
  try { PRODUTOS = (await api("GET", "/api/produtos")).produtos; desenharPacotes(); }
  catch (e) { $("#lista-pacotes").replaceChildren(el("p", { class: "msg erro" }, e.message)); }
  try { const d = await api("GET", "/api/conta/eu"); if (d.logado) cliente = d.cliente; } catch { /* segue deslogado */ }
  desenharTopo();
});
