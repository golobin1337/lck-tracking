'use client'

import * as React from 'react'
import { Copy, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = React.useState(false)
  function copy() {
    navigator.clipboard?.writeText(code)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-lg border border-border bg-background/60 p-3 pr-12 font-mono text-xs leading-relaxed">
        <code>{code}</code>
      </pre>
      <Button
        variant="ghost"
        size="icon"
        onClick={copy}
        title="Copiar"
        className="absolute right-2 top-2 border border-border bg-card shadow-sm hover:bg-card"
      >
        {copied ? <Check className="text-success" /> : <Copy />}
      </Button>
    </div>
  )
}

export function InstallSnippet({
  offerSlug,
  offerName,
}: {
  offerSlug: string
  offerName: string
}) {
  const [origin, setOrigin] = React.useState('https://SEU-APP')

  React.useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  const scriptTag = `<script defer src="${origin}/t.js" data-base="${origin}" data-offer="${offerSlug}"></script>`

  const checkoutHint = `<script>
(function () {
  function withLck(cb){var n=0,t=setInterval(function(){if(window.lck&&window.lck.id){clearInterval(t);cb();}else if(++n>60)clearInterval(t);},150);}
  function isCheckout(a){return a&&a.href&&(a.href.indexOf('pay.wiapy.com')>-1||a.href.indexOf('checkout.wiapy.com')>-1);}
  function inject(a){try{var u=new URL(a.href);u.searchParams.set('utm_content',window.lck.id);a.href=u.toString();}catch(e){}}
  // passada inicial: deixa os hrefs ja corretos (hover / abrir em nova aba)
  withLck(function(){document.querySelectorAll('a[href*="wiapy.com"]').forEach(function(a){if(isCheckout(a))inject(a);});});
  // delegacao: pega links criados depois e garante o id no clique
  document.addEventListener('click', function(e){
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if(!isCheckout(a) || !window.lck || !window.lck.id) return;
    inject(a);
    var v = parseFloat(a.getAttribute('data-value'));
    var params = { currency: 'BRL' };
    if(!isNaN(v)) params.value = v;
    try{ window.lck.track('InitiateCheckout', params); }catch(e){}
  }, true);
})();
</script>`

  const hotmartHint = `<script>
(function () {
  function withLck(cb){var n=0,t=setInterval(function(){if(window.lck&&window.lck.id){clearInterval(t);cb();}else if(++n>60)clearInterval(t);},150);}
  function isCheckout(a){return a&&a.href&&a.href.indexOf('hotmart.com')>-1;}
  function inject(a){try{var u=new URL(a.href);u.searchParams.set('sck',window.lck.id);a.href=u.toString();}catch(e){}}
  // passada inicial
  withLck(function(){document.querySelectorAll('a[href*="hotmart.com"]').forEach(function(a){if(isCheckout(a))inject(a);});});
  // delegacao: pega links criados depois e garante o id no clique
  document.addEventListener('click', function(e){
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if(!isCheckout(a) || !window.lck || !window.lck.id) return;
    inject(a);
    try{ window.lck.track('InitiateCheckout', { currency: 'BRL' }); }catch(e){}
  }, true);
})();
</script>`

  const eventsHint = `// Dispare eventos do funil (Pixel + GA4 + CAPI, com dedup):
lck.track('ViewContent',       { content_name: 'Página de vendas' })
lck.track('InitiateCheckout',  { value: 197, currency: 'BRL' })
lck.track('Lead')

// Enriqueça o visitante quando souber e-mail/telefone (hash é no servidor):
lck.identify({ email: 'cliente@email.com', phone: '11988887777' })`

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h3 className="font-semibold">
          1. Cole o script nas páginas da oferta {offerName}
        </h3>
        <p className="mb-2 text-xs text-muted-foreground">
          No <code className="font-mono">&lt;head&gt;</code> das páginas do funil
          <b> desta oferta</b>. O <code className="font-mono">data-offer</code>{' '}
          abaixo carimba os dados na oferta <b>{offerName}</b>.
        </p>
        <CodeBlock code={scriptTag} />
      </div>

      <div>
        <h3 className="font-semibold">2. Checkout da Wiapy (automático)</h3>
        <p className="mb-2 text-xs text-muted-foreground">
          Cole este bloco <b>junto do script acima</b> (serve igual em toda
          página com checkout Wiapy). Ele injeta sozinho o{' '}
          <code className="font-mono">utm_content=&lt;id&gt;</code> em todo link
          de checkout (<code className="font-mono">pay.wiapy.com</code> /{' '}
          <code className="font-mono">checkout.wiapy.com</code>) e dispara{' '}
          <code className="font-mono">InitiateCheckout</code> no clique. A Wiapy
          devolve o <code className="font-mono">utm_content</code> no webhook e o
          sistema casa a compra com o visitante. Opcional:{' '}
          <code className="font-mono">data-value</code> no link para enviar o
          valor.
        </p>
        <CodeBlock code={checkoutHint} />
      </div>

      <div>
        <h3 className="font-semibold">3. Checkout da Hotmart (automático)</h3>
        <p className="mb-2 text-xs text-muted-foreground">
          Só se a oferta <b>também</b> vende na Hotmart. Cole este bloco{' '}
          <b>junto do script do passo 1</b>. Ele injeta o{' '}
          <code className="font-mono">sck=&lt;id&gt;</code> em todo link de
          checkout da Hotmart (<code className="font-mono">hotmart.com</code>) —
          a Hotmart devolve o <code className="font-mono">sck</code> no webhook e
          o sistema casa a compra com o visitante.
        </p>
        <CodeBlock code={hotmartHint} />
      </div>

      <div>
        <h3 className="font-semibold">4. Eventos do funil (opcional)</h3>
        <p className="mb-2 text-xs text-muted-foreground">
          O <code className="font-mono">PageView</code> é disparado
          automaticamente. Para os demais, chame{' '}
          <code className="font-mono">lck.track()</code> nos cliques/etapas.
        </p>
        <CodeBlock code={eventsHint} />
      </div>
    </div>
  )
}
