/**
 * Catálogo de propostas do robô (usado pela tela Análise e por api/config.js).
 * Cada proposta é UM ajuste pequeno que dá para medir. Quando o Thiago aprova, "ordem" vai para o arquivo que o robô lê.
 * id: nunca reaproveite nem mude (fica gravado). area: a mesma de diagnostico.js. ordem: texto que o robô segue. mostra: o mesmo em português, quando a ordem é em inglês.
 */
(function (g) {
  const P = (id, area, titulo, ordem, mostra) => ({ id, area, titulo, ordem, mostra: mostra || ordem });
  const PROPOSTAS = {
    nv: [
      P('nv-gancho-1', 'gancho', 'Primeira frase com até 8 palavras', 'GANCHO: a primeira frase tem no máximo 8 palavras (antes eram 12) e já diz a coisa mais absurda que o bicho faz. O 1º quadro mostra o bicho fazendo isso.'),
      P('nv-gancho-2', 'gancho', 'Esconder o nome do bicho no começo', 'GANCHO: comece pela cena mais estranha, sem dizer o nome do bicho. O nome só aparece entre 3 e 5 segundos.'),
      P('nv-ret-1', 'retencao', 'Encurtar para 25 a 28 segundos', 'DURAÇÃO: faça os Shorts com 25 a 28 segundos (antes ia até 35). Corte contexto, nunca a resposta do gancho.'),
      P('nv-ret-2', 'retencao', 'Virada mais cedo e uma segunda surpresa', 'RITMO: a virada entra aos 8 segundos (antes 10 a 12) e um segundo fato surpreendente entra perto dos 18 segundos.'),
      P('nv-tema-1', 'tema', 'Mais bicho que engana ou caça outro bicho', 'TEMA: 3 dos próximos 7 Shorts são de bicho que engana, espiona ou caça outro bicho, como o da cobra espiã. Assuntos novos, sem repetir o histórico.'),
      P('nv-tema-2', 'tema', 'Bichos que o brasileiro encontra em casa ou na rua', 'TEMA: 3 dos próximos 7 Shorts são de bicho que o brasileiro encontra em casa, na rua ou na praia, com um fato que quase ninguém sabe.'),
      P('nv-insc-1', 'inscritos', 'Dizer o que a pessoa ganha ao seguir', 'FINAL: troque "Segue o Nunca Visto." por "Segue: todo dia um bicho que você nunca viu." Fala curta, até 3 segundos, sem botão vermelho.'),
    ],
    vcd: [
      P('vcd-gancho-1', 'gancho', 'Abrir com o prêmio na tela', 'GANCHO: a primeira frase tem no máximo 8 palavras em inglês e já traz o prêmio (dinheiro, arma, lugar). O 1º quadro mostra exatamente isso, com cena oficial.'),
      P('vcd-gancho-2', 'gancho', 'Abrir com o erro que o jogador comete', 'GANCHO: abra com um erro real do jogador ("You\'re losing money in GTA 6"). Só use se o fato estiver confirmado em 2 fontes.'),
      P('vcd-ret-1', 'retencao', 'Encurtar para 30 a 35 segundos', 'DURAÇÃO: faça os Shorts com 30 a 35 segundos (antes 35 a 45). Corte o contexto, não a entrega.'),
      P('vcd-ret-2', 'retencao', 'Entregar metade da resposta aos 10 segundos', 'RITMO: dê a primeira metade da resposta até os 10 segundos e guarde a parte mais útil para os 5 segundos finais.'),
      P('vcd-tema-1', 'tema', 'Mais dinheiro, arma e sala secreta', 'TEMA: 4 dos próximos 7 Shorts são "How to" ou "Where to find" sobre dinheiro, arma ou lugar secreto, com cena oficial que mostre.'),
      P('vcd-tema-2', 'tema', 'Fazer a parte 2 do Short mais visto do mês', 'TEMA: faça a parte 2 do Short com mais views dos últimos 28 dias: mesmo assunto, fato novo e outro gancho.'),
      P('vcd-insc-1', 'inscritos', 'Convite falado para seguir', 'FINAL: antes do loop, a voz diz "Follow for the next GTA 6 secret", em até 2 segundos. Sem botão na tela e sem vermelho.'),
    ],
    ms: [
      P('ms-gancho-1', 'gancho', 'Short começa na acusação', 'SHORT, GANCHO: a primeira frase é uma acusação ou um fato concreto do personagem, com até 10 palavras, sem apresentar o assunto.'),
      P('ms-gancho-2', 'gancho', 'Short começa na cena, não na fala', 'SHORT, GANCHO: abra com 1 segundo da cena mais forte com som, e a primeira frase explica o que acabou de acontecer.'),
      P('ms-ret-1', 'retencao', 'Shorts de até 40 segundos', 'SHORT, DURAÇÃO: escreva com no máximo 100 palavras (cerca de 40 segundos) e guarde a resposta para a última frase.'),
      P('ms-ret-2', 'retencao', 'Uma pergunta só por Short', 'SHORT, ROTEIRO: cada Short abre uma única pergunta e só fala do que ajuda a responder. O resto vira outro Short.'),
      P('ms-capa-1', 'capa', 'Trocar capa e título do longo mais recente', 'LONGO, CAPA E TÍTULO: refaça a capa e o título do longo mais recente. Rosto grande, até 3 palavras na capa, título de 5 a 8 palavras com tensão, um sem repetir o outro.'),
      P('ms-capa-2', 'capa', 'Testar capa sem texto', 'LONGO, CAPA: o próximo longo sai com capa sem texto. Dois personagens em conflito e a emoção no rosto.'),
      P('ms-ini-1', 'inicio', 'Prova do título nos primeiros 7 segundos', 'LONGO, COMEÇO: nos primeiros 7 segundos (cerca de 20 palavras) mostre a cena que prova o título. O contexto vem depois.'),
      P('ms-longo-1', 'retLongo', 'Pergunta nova a cada minuto', 'LONGO, RITMO: abra uma pergunta nova a cada 60 a 90 segundos e só responda a do título no último bloco.'),
      P('ms-tema-1', 'tema', 'Não repetir personagem em Shorts seguidos', 'SHORT, TEMA: nunca faça 2 Shorts seguidos do mesmo personagem ou do mesmo conflito.'),
      P('ms-insc-1', 'inscritos', 'Convite ligado à próxima história', 'FINAL: convide para seguir citando a próxima história do canal, em até 3 segundos.'),
    ],
    vf: [
      P('vf-gancho-1', 'gancho', 'Começar no momento do susto', 'HOOK: start inside the scariest moment of the story, in 10 words or fewer. Say where and when only after 3 seconds.', 'A história começa no momento mais assustador, em até 10 palavras. Onde e quando só depois de 3 segundos.'),
      P('vf-ret-1', 'retencao', 'Histórias mais curtas', 'LENGTH: write the Short stories to run at most 40 seconds, with the reveal in the last sentence.', 'Os Shorts passam a ter no máximo 40 segundos, com a revelação na última frase.'),
      P('vf-tema-1', 'tema', 'Mais medo dentro de casa', 'TOPIC: 3 of the next 7 stories happen inside an ordinary home at night, like the baby crying outside the door.', '3 das próximas 7 histórias acontecem dentro de uma casa comum, à noite, como a do bebê chorando do lado de fora.'),
      P('vf-insc-1', 'inscritos', 'Convite dentro da história', 'ENDING: the narrator invites the listener to follow as part of the story, in 3 seconds or less.', 'O narrador convida a seguir o canal como se fosse parte da história, em até 3 segundos.'),
    ],
  };
  g.PROPOSTAS = PROPOSTAS;
})(typeof window !== 'undefined' ? window : globalThis);
