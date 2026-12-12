(function (root) {
  'use strict';
  const tracks = [
    {id:'odds', no:'01', icon:'◴', title:'读懂下注价格', short:'底池赔率', subtitle:'先知道这次跟注，需要多高胜率。', level:'基础', minutes:4, skill:'计算跟注门槛', color:'ochre'},
    {id:'catch', no:'02', icon:'♠', title:'河牌，该不该跟？', short:'河牌抓诈', subtitle:'把对手的范围，放到价格旁边比较。', level:'应用', minutes:6, skill:'范围与跟注', color:'teal'},
    {id:'bluff', no:'03', icon:'↗', title:'一次诈唬的成本', short:'诈唬决策', subtitle:'他需要弃掉多少手牌，这次下注才值得？', level:'应用', minutes:5, skill:'下注与弃牌率', color:'red'}
  ];
  const configs = {
    odds: [[20,10],[24,8],[20,20],[16,24],[30,10],[40,10]],
    catch: [[20,10,8,4],[20,20,8,3],[24,8,8,2],[20,10,6,2],[20,30,8,6],[24,12,9,2]],
    bluff: [[20,10,.4],[20,20,.4],[24,8,.3],[20,30,.5],[20,10,1/3],[30,15,.45]]
  };
  const oddsTitles=['半池下注的价格','小下注，也要算清楚','面对满池下注','超池下注的门槛','三分之一池','四分之一池'];
  const catchTitles=['顶对，面对半池下注','更大的下注','便宜的跟注一定好吗','恰好在盈亏平衡点','大下注，也可能值得跟','对手的诈唬够多吗'];
  const bluffTitles=['半池诈唬，值得吗','满池下注的成本','小尺度的尝试','更大的下注要更多弃牌','过牌和下注，一样好吗','一次有依据的下注'];
  const questions = [];
  for (const kind of ['odds','catch','bluff']) configs[kind].forEach((c,i)=>{
    const [pot,bet,x,y]=c;
    const q={id:`${kind}-${i+1}`,kind,index:i,pot,bet,
      title:({odds:oddsTitles,catch:catchTitles,bluff:bluffTitles})[kind][i],
      hero:kind==='bluff'?['Ts','9s']:['As','Qd'],
      board:kind==='bluff'?['Ac','Kd','7s','4h','2c']:['Qc','8h','4s','2d','Kc'],
      prompt:kind==='odds'?'这次跟注，至少需要多高的胜率？':kind==='catch'?'根据本题给定的对手范围，你会怎么做？':'只比较过牌和这个下注尺度，你会怎么做？',
      hint:kind==='odds'?'先算跟注后的总底池。你的跟注也要放进去。':kind==='catch'?'先算你能打赢的组合占比，再和跟注门槛比较。':'先想清楚：对手弃牌，你赢多少；他跟注，你亏多少。',
      takeaway:kind==='odds'?'跟注门槛 = 跟注金额 ÷ 跟注后的总底池。':kind==='catch'?'先看你对范围的胜率，再看这次跟注的价格。':'零胜率诈唬的门槛 = 下注金额 ÷（下注前底池 + 下注金额）。'
    };
    if(kind==='odds') q.change={label:'只改变下注大小',description:`其他条件不变，对手改为下注 ${bet===pot?pot/2:pot} bb。`,values:{bet:bet===pot?pot/2:pot}};
    if(kind==='catch') {
      q.value=x;q.bluffs=y;
      q.change={label:'只改变诈唬组合数量',description:`价格不变，对手的诈唬从 ${y} 个组合变为 ${y<=3?6:1} 个。`,values:{bluffs:y<=3?6:1}};
    }
    if(kind==='bluff') {
      q.folds=x;
      q.change={label:'只改变对手弃牌率',description:`下注尺度不变，对手的弃牌率改为 ${x>.34?'20%':'50%'}。`,values:{folds:x>.34?.2:.5}};
    }
    questions.push(q);
  });
  const lessons={
    odds:{title:'先算价格，再决定是否跟注',intro:'底池赔率回答一个很具体的问题：这次投入，需要多高的胜率才能收支相抵。',formula:'所需胜率 = 跟注金额 ÷ 跟注后的总底池',example:'对手下注前底池 20 bb，下注 10 bb。你跟注 10 bb 后，总底池是 40 bb；门槛是 10 ÷ 40 = 25%。',points:['“当前底池”是否已经包含对手下注，需要先分清。','25% 是跟注的盈亏平衡门槛，不是你实际持牌的胜率。','本训练限定河牌直接摊牌、忽略抽水；不能把公式直接当成前面每条街的完整策略。'],source:'https://pokercoaching.com/blog/pot-odds-in-poker/',sourceName:'PokerCoaching · Pot Odds in Poker'},
    catch:{title:'牌力，要放到对手的范围里看',intro:'抓诈时，问题是这手牌能打赢对手下注范围中的多少组合，而不只是你有没有顶对。',formula:'本题胜率 = 诈唬组合 ÷（价值组合 + 诈唬组合）',example:'设对手有 8 个你打不赢的价值组合，和 4 个你能打赢的诈唬组合，且等概率出现。你的胜率是 4 ÷ 12 ≈ 33.3%。面对半池下注的 25% 门槛，跟注的期望收益为正。',points:['这里的组合和频率是题目条件，实际对手不会把范围直接告诉你。','本题无平局、每个组合权重相等，并且只比较跟注和弃牌。','在盈亏平衡点，两个动作都可以；短期输赢不能替代对决策的评价。'],source:'https://pokercoaching.com/poker-math/',sourceName:'PokerCoaching · Pot Odds, EV, and Equity'},
    bluff:{title:'诈唬，要让弃牌收益覆盖成本',intro:'在被跟注一定输的简化河牌场景里，下注的价值来自对手弃牌。下注越大，每次失败损失越多。',formula:'所需弃牌率 = 下注金额 ÷（底池 + 下注金额）',example:'底池 20 bb，尝试下注 10 bb。对手弃牌时赢 20 bb，被跟注时亏 10 bb。如果弃牌率为 40%，期望收益 = 40% × 20 − 60% × 10 = +2 bb。',points:['本题假设过牌直接摊牌且一定输，被跟注也一定输。','弃牌率由题目给定，不代表对真实玩家的预测。','这只是给定尺度的下注与过牌比较，不能据此断言这是所有尺度中的最优下注。'],source:null}
  };
  root.RiverData={tracks,questions,lessons};
  if(typeof module!=='undefined'&&module.exports)module.exports=root.RiverData;
})(typeof window==='undefined'?globalThis:window);
