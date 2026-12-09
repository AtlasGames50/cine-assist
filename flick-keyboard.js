(()=>{'use strict';
// Local flick keyboard. No text is sent to any service.
// Direction order: tap, left, up, right, down.
const kana=[['あ','い','う','え','お'],['か','き','く','け','こ'],['さ','し','す','せ','そ'],['た','ち','つ','て','と'],['な','に','ぬ','ね','の'],['は','ひ','ふ','へ','ほ'],['ま','み','む','め','も'],['や','「','ゆ','」','よ'],['ら','り','る','れ','ろ'],['わ','を','ん','ー',''],['、','。','?','!','']];
const latin=[['@','#','/','&','_'],['A','B','C','',''],['D','E','F','',''],['G','H','I','',''],['J','K','L','',''],['M','N','O','',''],['P','Q','R','S',''],['T','U','V','',''],['W','X','Y','Z',''],["'",'"','(',')',''],['.',',','?','!','']];
const numbers=[['1','☆','♪','→',''],['2','¥','$','€',''],['3','%','°','#',''],['4','○','*','・',''],['5','+','×','÷',''],['6','<','=','>',''],['7','「','」',':',''],['8','〒','々','〆',''],['9','^','|','\\',''],['0','〜','…','',''],['.',',','-','/','']];
const brackets=['(',')','[',']',''];
const dictionary={
'あかるい':['明るい'],'あかり':['明かり','灯り'],'あさ':['朝'],'あした':['明日'],'あつい':['暑い','厚い'],'あんけん':['案件'],'いち':['位置','一'],'いどう':['移動'],'いりぐち':['入口'],'いろ':['色'],'いろおんど':['色温度'],'いんさつ':['印刷'],'うえ':['上'],'うしろ':['後ろ'],'うつす':['映す','写す'],'えいぞう':['映像'],'えいが':['映画'],'えんしゅつ':['演出'],'おく':['奥','置く'],'おくがい':['屋外'],'おくない':['屋内'],'おんど':['温度'],'かいし':['開始'],'かいじょう':['会場'],'かくど':['角度'],'かくにん':['確認'],'かげ':['影'],'かしょ':['箇所'],'かた':['型','方'],'かたむき':['傾き'],'かっと':['カット'],'かべ':['壁'],'かめら':['カメラ'],'かめらまん':['カメラマン'],'かめらめい':['カメラ名'],'かめらわーく':['カメラワーク'],'かんとく':['監督'],'かんど':['感度'],'きー':['キー'],'きゃく':['客'],'きょり':['距離'],'きろく':['記録'],'きんきゅう':['緊急'],'きょう':['今日'],'きのう':['昨日'],'くうかん':['空間'],'くろ':['黒'],'くろつぶれ':['黒潰れ'],'けいかく':['計画'],'けいこうとう':['蛍光灯'],'けんとう':['検討'],'げんば':['現場'],'こーど':['コード'],'こうばん':['香盤'],'こうばんひょう':['香盤表'],'こうりょう':['光量'],'こうせい':['構成'],'こうほ':['候補'],'こてい':['固定'],'さいしゅう':['最終'],'さいめいぶ':['最明部'],'さいあんぶ':['最暗部'],'さつえい':['撮影'],'さつえいび':['撮影日'],'さつえいじょけん':['撮影条件'],'さつえいぶ':['撮影部'],'さつえいじょしゅ':['撮影助手'],'さつえいはいちず':['撮影配置図'],'さゆう':['左右'],'さんきゃく':['三脚'],'しかく':['四角','視覚'],'した':['下'],'しっぱい':['失敗'],'しろ':['白'],'しろとび':['白飛び'],'しゃしん':['写真'],'しゃったー':['シャッター'],'しゅうせい':['修正'],'しゅうりょう':['終了'],'しゅだい':['主題'],'しゅつえん':['出演'],'しゅろく':['収録'],'しょうめい':['照明'],'しょうひん':['商品'],'じかん':['時間'],'じゅんび':['準備'],'じんぶつ':['人物'],'すたんぷ':['スタンプ'],'すたじお':['スタジオ'],'せってい':['設定'],'せんさー':['センサー'],'せんたー':['センター'],'そうさ':['操作'],'たいよう':['太陽'],'たて':['縦'],'たんたま':['単玉'],'ちょうせい':['調整'],'ついか':['追加'],'ていし':['停止'],'ていく':['テイク'],'てすと':['テスト'],'てんき':['天気'],'てんきょ':['転記'],'でーた':['データ'],'でんげん':['電源'],'とうきょう':['東京'],'とくしゅ':['特殊'],'とりけし':['取消'],'なまえ':['名前'],'にほんご':['日本語'],'にゅうりょく':['入力'],'はいち':['配置'],'はいちず':['配置図'],'はいけい':['背景'],'はんしゃ':['反射'],'ばいりつ':['倍率'],'ばみり':['バミリ'],'ひかり':['光'],'ひだり':['左'],'ひと':['人'],'ひょうじ':['表示'],'びじゅつ':['美術'],'びこう':['備考'],'ふぃるたー':['フィルター'],'ふぁいる':['ファイル'],'ふぉーかす':['フォーカス'],'ふくしょう':['副照'],'へんこう':['変更'],'へんしゅう':['編集'],'へんかん':['変換'],'べーす':['ベース'],'ほぞん':['保存'],'ほそく':['補足'],'ほそくせつめい':['補足説明'],'ほせい':['補正'],'まえ':['前'],'まち':['待ち','街'],'みぎ':['右'],'めいしょう':['名称'],'もじ':['文字'],'めも':['メモ'],'よこ':['横'],'よてい':['予定'],'らいと':['ライト'],'らいてぃんぐ':['ライティング'],'れんず':['レンズ'],'れんずめい':['レンズ名'],'れんたる':['レンタル'],'ろけ':['ロケ'],'ろしゅつ':['露出'],'ろしゅつさ':['露出差'],'ろーる':['ロール'],'ふぉーまっと':['フォーマット'],'しぼり':['絞り'],'ちると':['チルト'],'ずーむ':['ズーム'],'きざい':['機材'],'きゃぷちゃー':['キャプチャー'],'はじめ':['初め','始め'],'おわり':['終わり'],'おさえ':['抑え'],'ふろんと':['フロント'],'ばっく':['バック'],'さいど':['サイド'],'とっぷ':['トップ'],'ふっと':['フット'],'しんき':['新規'],'さんこう':['参考'],'けっか':['結果'],'そうき':['早期'],'ひよう':['費用'],'きょうゆう':['共有'],'しりょう':['資料'],'ずめん':['図面'],'ず':['図'],'れんらく':['連絡'],'かいしゃ':['会社'],'なか':['中'],'しょうさい':['詳細'],'さんこうしゃしん':['参考写真'],'ちゅうい':['注意'],'ちゅういじこう':['注意事項'],'かんりょう':['完了'],'さくじょ':['削除'],'みてい':['未定'],'みにゅうりょく':['未入力'],'どうが':['動画'],'せつめい':['説明'],'さくせい':['作成'],'がぞう':['画像'],'かくてい':['確定'],'きゃんせる':['キャンセル'],'てきすと':['テキスト'],'もーど':['モード'],'おりじなる':['オリジナル'],'しんぷる':['シンプル'],'しょき':['初期'],'たいしょう':['対象'],'けいそく':['計測'],'そくこう':['測光'],'さつえいじかん':['撮影時間'],'こうしん':['更新'],'ひょうじゅん':['標準'],'しきちょう':['色調'],'いろみ':['色味'],'ろしゅつけい':['露出計'],'てんとう':['点灯'],'しょうとう':['消灯'],'ちょうこう':['調光'],'きゃくほん':['脚本'],'さくひん':['作品'],'ほんばん':['本番'],'りはーさる':['リハーサル'],'ちぇっく':['チェック'],'ちゅうしゃじょう':['駐車場'],'かいじょ':['解除'],'けいか':['経過'],'はんてん':['反転'],'かいてん':['回転'],'かくだい':['拡大'],'しゅくしょう':['縮小'],'ほうこう':['方向'],'ちゅうしん':['中心'],'ちょくせん':['直線'],'えん':['円'],'しかくけい':['四角形'],'さんかく':['三角'],'ほーむ':['ホーム'],'てん':['点'],'せん':['線'],'かいぞうど':['解像度'],'がかく':['画角'],'はいぱー':['ハイパー'],'たかさ':['高さ'],'ひくい':['低い'],'たかい':['高い'],'おおきい':['大きい'],'ちいさい':['小さい'],'おくゆき':['奥行き'],'はば':['幅'],'しんど':['深度'],'おと':['音'],'ろくおん':['録音'],'せいさく':['制作','製作'],'かいとう':['回答'],'かり':['仮'],'げんこう':['原稿'],'おねがい':['お願い'],'ありがとう':['有難う'],'ございます':['ございます'],'です':['です'],'ます':['ます'],'の':['の'],'を':['を'],'に':['に'],'が':['が'],'と':['と'],'は':['は'],'で':['で'],'へ':['へ'],'から':['から'],'まで':['まで'],'する':['する'],'した':['した','下'],'して':['して'],'すること':['すること']
};
const kata=s=>s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+96));
const hira=s=>s.replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
const variants=['あぁ','いぃ','うぅゔ','えぇ','おぉ','かが','きぎ','くぐ','けげ','こご','さざ','しじ','すず','せぜ','そぞ','ただ','ちぢ','つっづ','てで','とど','はばぱ','ひびぴ','ふぶぷ','へべぺ','ほぼぽ','やゃ','ゆゅ','よょ','わゎ'];
function variant(c){const h=hira(c),group=variants.find(g=>g.includes(h));if(!group)return c;const next=group[(group.indexOf(h)+1)%group.length];return c===h?next:kata(next)}
function flickIndex(dx,dy,threshold=12){if(Math.hypot(dx,dy)<threshold)return 0;return Math.abs(dx)>Math.abs(dy)?(dx<0?1:3):(dy<0?2:4)}
// The extended lexicon is loaded once in the parent document, on first use.
// Sorted compact strings avoid allocating hundreds of thousands of entry objects.
const mozcBase=new URL('.',document.currentScript?.src||location.href).href;
function dictionaryHost(){try{if(window.parent!==window&&window.parent.location.origin===location.origin)return window.parent}catch{}return window}
function loadMozc(){const host=dictionaryHost();if(host.NoggyMozc?.length===10)return Promise.resolve(true);if(host.__noggyMozcLoad)return host.__noggyMozcLoad;const doc=host.document,loaded=new Set((host.NoggyMozc||[]).map(x=>x.part));let task;
 task=(async()=>{for(let n=0;n<10;n++){if(loaded.has(n))continue;const ok=await new Promise(resolve=>{const s=doc.createElement('script');s.src=new URL('mozc-dict-'+String(n).padStart(2,'0')+'.js',mozcBase).href;s.async=true;s.onload=()=>{s.remove();resolve(true)};s.onerror=()=>{s.remove();resolve(false)};doc.head.append(s)});if(!ok)continue}return host.NoggyMozc?.length===10})().finally(()=>{if(host.__noggyMozcLoad===task)delete host.__noggyMozcLoad});host.__noggyMozcLoad=task;return task
}
function mozcLine(data,key){if(typeof data!=='string'||!data.length)return null;let lo=0,hi=data.length;while(lo<hi){const mid=lo+Math.floor((hi-lo)/2),start=data.lastIndexOf('\n',mid-1)+1;let end=data.indexOf('\n',mid);if(end<0)end=data.length;const sep=data.indexOf('\t',start);if(sep<0||sep>end)return null;const reading=data.slice(start,sep);if(reading===key)return data.slice(sep+1,end).split('\t');if(reading<key)lo=end+1;else hi=start}return null}
const commonShortWords=Object.freeze({'あい':['愛','藍','合い','相','アイ'],'あう':['会う','合う','遭う'],'あお':['青','蒼','碧'],'あか':['赤','朱'],'いま':['今'],'いえ':['家'],'うえ':['上'],'した':['下'],'まえ':['前'],'あと':['後','跡'],'ひと':['人'],'もの':['物','者'],'こと':['事'],'きょう':['今日'],'あした':['明日'],'はな':['花','鼻'],'かみ':['紙','髪','神'],'みる':['見る','観る','診る'],'きく':['聞く','聴く','効く'],'かく':['書く','描く','掻く'],'とる':['撮る','取る','採る','録る'],'つく':['着く','付く','就く'],'かえる':['帰る','変える','替える','返る'],'いい':['良い','いい'],'ない':['無い','ない'],'おおきい':['大きい'],'ちいさい':['小さい']});
const workWords=Object.create(null);
for(const row of [
'おはようございます|おはようございます',
'おつかれさま|お疲れ様|お疲れさま',
'おつかれさまです|お疲れ様です|お疲れさまです',
'おつかれさまでした|お疲れ様でした',
'おせわになっております|お世話になっております',
'よろしくおねがいします|よろしくお願いします|宜しくお願いします',
'よろしくおねがいいたします|よろしくお願いいたします',
'ありがとうございます|ありがとうございます|有難うございます',
'ありがとうございました|ありがとうございました',
'もうしわけございません|申し訳ございません',
'すみません|すみません',
'かしこまりました|かしこまりました|畏まりました',
'しょうちしました|承知しました',
'りょうかいしました|了解しました',
'かくにんしました|確認しました',
'かくにんおねがいします|確認お願いします',
'ごかくにんください|ご確認ください',
'ごかくにんおねがいします|ご確認お願いします',
'おてすうおかけします|お手数おかけします',
'おてすうをおかけします|お手数をおかけします',
'おまたせしました|お待たせしました',
'ごれんらくありがとうございます|ご連絡ありがとうございます',
'ごれんらくいたします|ご連絡いたします',
'ごそうだん|ご相談',
'ごたいおう|ご対応',
'ごきょうりょく|ご協力',
'ごりょうしょうください|ご了承ください',
'しつれいします|失礼します',
'しつれいいたします|失礼いたします',
'おねがいします|お願いします',
'おねがいいたします|お願いいたします',
'してください|してください',
'していただけますか|していただけますか',
'していただきありがとうございます|していただきありがとうございます',
'してもよろしいでしょうか|してもよろしいでしょうか',
'できますか|できますか',
'できません|できません',
'さつえいじょしゅ|撮影助手',
'さつえいぶ|撮影部',
'さつえいかんとく|撮影監督',
'さつえいげんば|撮影現場',
'さつえいじょうけん|撮影条件',
'さつえいかいし|撮影開始',
'さつえいしゅうりょう|撮影終了',
'さつえいじゅんび|撮影準備',
'さつえいけいかく|撮影計画',
'さつえいきざい|撮影機材',
'さつえいでーた|撮影データ',
'さつえいはいちず|撮影配置図',
'さつえいび|撮影日',
'さつえいじかん|撮影時間',
'さつえいばしょ|撮影場所',
'さつえいひよう|撮影費用',
'さつえいきょか|撮影許可',
'かめらまん|カメラマン',
'かめらあしすたんと|カメラアシスタント',
'かめらわーく|カメラワーク',
'かめらてすと|カメラテスト',
'かめらちぇっく|カメラチェック',
'かめらいち|カメラ位置',
'かめらたかさ|カメラ高さ',
'かめらあんぐる|カメラアングル',
'れんずちぇっく|レンズチェック',
'れんずこうかん|レンズ交換',
'れんずめい|レンズ名',
'れんずまうんと|レンズマウント',
'しょうてんきょり|焦点距離',
'ひしゃたい|被写体',
'ひしゃたいきょり|被写体距離',
'ひしゃかいしんど|被写界深度',
'ろしゅつけい|露出計',
'ろしゅつほせい|露出補正',
'ろしゅつさ|露出差',
'ろしゅつだんすう|露出段数',
'ろしゅつせってい|露出設定',
'てきせいろしゅつ|適正露出',
'きじゅんろしゅつ|基準露出',
'かんど|感度',
'べーすかんど|ベース感度',
'いろおんど|色温度',
'いろかぶり|色かぶり|色被り',
'いろあい|色合い',
'いろみ|色味',
'ほわいとばらんす|ホワイトバランス',
'かいぞうど|解像度',
'がかく|画角',
'がめんひ|画面比',
'あすぺくとひ|アスペクト比',
'ふれーむれーと|フレームレート',
'こますう|コマ数',
'しゃったーそくど|シャッター速度',
'しゃったーすぴーど|シャッタースピード',
'しゃったーあんぐる|シャッターアングル',
'はいすぴーど|ハイスピード',
'すろーもーしょん|スローモーション',
'たいむらぷす|タイムラプス',
'しぼりち|絞り値',
'けんしゅつ|検出',
'じどうろしゅつ|自動露出',
'てぶれほせい|手ブレ補正|手振れ補正',
'しろとび|白飛び',
'くろつぶれ|黒潰れ',
'さいめいぶ|最明部',
'さいあんぶ|最暗部',
'きろくげんかい|記録限界',
'だいなみっくれんじ|ダイナミックレンジ',
'らちちゅーど|ラチチュード',
'がしつ|画質',
'かいちょう|階調',
'かいぞうかん|解像感',
'げんぞう|現像',
'いろほせい|色補正',
'いろへんかん|色変換',
'いろくうかん|色空間',
'からーぐれーでぃんぐ|カラーグレーディング',
'もにたーしゅつりょく|モニター出力',
'えいぞうしゅつりょく|映像出力',
'えいぞうぶんぱい|映像分配',
'えいぞうしんごう|映像信号',
'えいぞうきろく|映像記録',
'ろっくおん|ロックオン',
'しんごう|信号',
'ぶんぱいき|分配器',
'へんかんき|変換器',
'でんそう|伝送',
'むせんでんそう|無線伝送',
'むせんき|無線機',
'そうしんき|送信機',
'じゅしんき|受信機',
'そうしん|送信',
'じゅしん|受信',
'せつぞく|接続',
'でんげんきょうきゅう|電源供給',
'でんげんけーぶる|電源ケーブル',
'ばってりー|バッテリー',
'じゅうでんき|充電器',
'じゅうでん|充電',
'さんきゃく|三脚',
'うんだい|雲台',
'いちきめ|位置決め',
'きじゅんいち|基準位置',
'はじまりいち|始まり位置',
'おわりいち|終わり位置',
'かいしいち|開始位置',
'しゅうりょういち|終了位置',
'かいてんかくど|回転角度',
'かどうはんい|可動範囲',
'えんかくそうさ|遠隔操作',
'こていぐ|固定具',
'とりつけ|取り付け',
'とりはずし|取り外し',
'ちょうせい|調整',
'ふぉーかすぷーる|フォーカスプール',
'ふぉーかすぷらー|フォーカスプラー',
'ふぉろーふぉーかす|フォローフォーカス',
'ずーむれんず|ズームレンズ',
'たんしょうてんれんず|単焦点レンズ',
'たんたま|単玉',
'こうかく|広角',
'ちょうこうかく|超広角',
'ひょうじゅんれんず|標準レンズ',
'ぼうえん|望遠',
'ちょうぼうえん|超望遠',
'ぎょがん|魚眼',
'あなもふぃっく|アナモフィック',
'あなも|アナモ',
'てぃると|ティルト',
'ちると|チルト',
'ぱん|パン',
'ろーる|ロール',
'ふかん|俯瞰',
'まふかん|真俯瞰',
'かくど|角度',
'せいめん|正面',
'そくめん|側面',
'はいめん|背面',
'さゆう|左右',
'ぜんご|前後',
'じょうげ|上下',
'じょうめん|上面',
'ていめん|底面',
'しょーと|ショート',
'ろんぐ|ロング',
'よこいち|横位置',
'たていち|縦位置',
'ばみり|バミリ',
'ばみりばんごう|バミリ番号',
'こうばん|香盤',
'こうばんひょう|香盤表',
'かっとばんごう|カット番号',
'かっとわり|カット割り',
'かっとおわり|カット終わり',
'ほんばん|本番',
'りはーさる|リハーサル',
'てすとさつえい|テスト撮影',
'ろけはん|ロケハン',
'ろけち|ロケ地',
'げんばいり|現場入り',
'しゅうごうじかん|集合時間',
'しゅうごうばしょ|集合場所',
'きざいはんにゅう|機材搬入',
'きざいはんしゅつ|機材搬出',
'きざいへんきゃく|機材返却',
'きざいはっちゅう|機材発注',
'きざいりすと|機材リスト',
'きざいけんぴん|機材検品',
'きざいせいび|機材整備',
'きざいれんたる|機材レンタル',
'きざいひ|機材費',
'せいさくぶ|制作部|製作部',
'しょうめいぶ|照明部',
'ろくおんぶ|録音部',
'びじゅつぶ|美術部',
'えんしゅつぶ|演出部',
'へんしゅうぶ|編集部',
'かんとく|監督',
'じょかんとく|助監督',
'しょうめいぎし|照明技師',
'はいちず|配置図',
'しょうめいはいち|照明配置',
'しょうめいきざい|照明機材',
'ちょうこう|調光',
'こうりょう|光量',
'こうげん|光源',
'はんしゃこう|反射光',
'ちょくしゃこう|直射光',
'かんせつこう|間接光',
'しゃこう|遮光',
'はんしゃばん|反射板',
'ばうんす|バウンス',
'でぃふゅーず|ディフューズ',
'でぃふゅーざー|ディフューザー',
'そふとぼっくす|ソフトボックス',
'ぐりっど|グリッド',
'きーらいと|キーライト',
'ふぃるらいと|フィルライト',
'ばっくらいと|バックライト',
'ふろんとらいと|フロントライト',
'さいどらいと|サイドライト',
'とっぷらいと|トップライト',
'ふっとらいと|フットライト',
'かげ|影|陰',
'じんぶつ|人物',
'しょうひん|商品',
'びじゅつ|美術',
'こどうぐ|小道具',
'おおどうぐ|大道具',
'ころび|転び',
'げんば|現場',
'ろけばす|ロケバス',
'れんたかー|レンタカー',
'うんぱん|運搬',
'くるま|車',
'ちゅうしゃじょう|駐車場',
'いどうきょり|移動距離',
'いどうじかん|移動時間',
'こうつうひ|交通費',
'せいきゅうしょ|請求書',
'みつもりしょ|見積書',
'りょうしゅうしょ|領収書',
'はっちゅうしょ|発注書',
'しはらいきじつ|支払期日',
'しはらいきげん|支払期限',
'せいきゅうさき|請求先',
'せいきゅうきんがく|請求金額',
'けいひせいさん|経費精算',
'きんがく|金額',
'にゅうきん|入金',
'しゅっきん|出金',
'あれくさ|ALEXA|アレクサ',
'あれくさみに|ALEXA Mini',
'あれくささんじゅうご|ALEXA 35',
'べにす|VENICE|ベニス',
'べにすつー|VENICE 2',
'ぶらの|BURANO|ブラーノ',
'ぶらーの|BURANO|ブラーノ',
'こもど|KOMODO|コモド',
'こもどえっくす|KOMODO-X',
'ぶいらぷたー|V-RAPTOR',
'そにー|SONY|ソニー',
'きやのん|Canon|キヤノン',
'きゃのん|Canon|キヤノン',
'ふじふいるむ|FUJIFILM|富士フイルム',
'ふじふぃるむ|FUJIFILM|富士フイルム',
'ぱなそにっく|Panasonic|パナソニック',
'あーりー|ARRI',
'れっど|RED|レッド',
'ぶらっくまじっく|Blackmagic Design',
'すもーるえいちでぃー|SmallHD',
'ぽーときーず|Portkeys',
'てらでっく|Teradek',
'あくすーん|Accsoon|アクスーン',
'おこなー|OConnor|オコナー',
'ざはとらー|Sachtler|ザハトラー',
'せこにっく|SEKONIC|セコニック',
'でぃーもんくあっど|DMON-QUAD',
'すもーるりぐ|SmallRig',
'かーるつぁいす|Carl Zeiss|カールツァイス',
'つぁいす|ZEISS|ツァイス',
'あんじぇにゅー|Angénieux',
'くっく|Cooke',
'あいえすおー|ISO',
'えふぴーえす|FPS',
'えぬでぃー|ND',
'えすでぃーあい|SDI',
'えいちでぃーえむあい|HDMI',
'ぴーでぃーえふ|PDF',
'じぇいぺぐ|JPEG',
'ろー|RAW|ロー',
'えすろぐ|S-Log',
'えすろぐすりー|S-Log3',
'ぷろれす|ProRes',
'てぃーすとっぷ|T Stop',
'えふすとっぷ|F Stop',
'きょうはさつえいです|今日は撮影です',
'あしたはさつえいです|明日は撮影です',
'さつえいをかいしします|撮影を開始します',
'さつえいがおわりました|撮影が終わりました',
'きざいをじゅんびします|機材を準備します',
'かくにんしてください|確認してください',
'かくにんをおねがいします|確認をお願いします',
'へんこうがありました|変更がありました',
'じかんがへんこうになりました|時間が変更になりました',
'しゅうごうじかんをかくにん|集合時間を確認',
'きざいをへんきゃくします|機材を返却します',
'かめらのせってい|カメラの設定',
'れんずをこうかん|レンズを交換',
'ろしゅつをあわせる|露出を合わせる',
'いろおんどをあわせる|色温度を合わせる',
'しょうめいをちょうせい|照明を調整',
'てすとをおこなう|テストを行う',
'じかんをかくにんする|時間を確認する',
'きょうのさつえい|今日の撮影',
'あしたのさつえい|明日の撮影',
'ふっています|降っています|振っています',
'ふっている|降っている|振っている',
'ふっていた|降っていた|振っていた',
'あめがふっています|雨が降っています',
'ゆきがふっています|雪が降っています',
'しりょうをおくってください|資料を送ってください',
'しゃしんをおくってください|写真を送ってください',
'きょうはあめがふっています|今日は雨が降っています',
'きょうははれています|今日は晴れています',
'おくれています|遅れています',
'むかっています|向かっています',
'つきました|着きました',
'とうちゃくしました|到着しました',
'しゅっぱつしました|出発しました',
'おわりました|終わりました',
'おわっています|終わっています',
'おくりました|送りました',
'うけとりました|受け取りました',
'うけとっています|受け取っています',
'じゅんびしています|準備しています',
'かくにんしています|確認しています',
'さつえいしています|撮影しています',
'きざいをつかっています|機材を使っています',
'いまむかっています|今向かっています',
'あとでれんらくします|後で連絡します',
'すこしおくれます|少し遅れます',
'いまのところ|今のところ',
'もんだいありません|問題ありません',
'もんだいないです|問題ないです',
'りょうかいです|了解です',
'おねがいできますか|お願いできますか',
'そういうことです|そういうことです',
'きょうのよてい|今日の予定',
'あしたのよてい|明日の予定',
'じゅんびができました|準備ができました',
'じゅんびができています|準備ができています',
'かくにんできました|確認できました',
'かくにんできません|確認できません',
'ていきてきに|定期的に',
'かしこまりました|かしこまりました',
'たいおうします|対応します',
'たいおういたします|対応いたします',
'しゅうせいしました|修正しました',
'へんこうしました|変更しました',
'こうしんしました|更新しました',
'ほぞんしました|保存しました',
'ひょうじされません|表示されません',
'かくにんできない|確認できない',
'りょうかいいたしました|了解いたしました',
'しょうちいたしました|承知いたしました',
'ほんじつ|本日',
'あす|明日',
'さくじつ|昨日',
'ごじつ|後日',
'らいしゅう|来週',
'こんしゅう|今週',
'せんしゅう|先週',
'らいげつ|来月',
'こんげつ|今月',
'せんげつ|先月',
'けんとうします|検討します',
'ごけんとうください|ご検討ください',
'へんしんおそくなりました|返信遅くなりました',
'れんらくがおそくなりました|連絡が遅くなりました',
'ごぶさたしております|ご無沙汰しております',
'ひきつづきよろしくおねがいします|引き続きよろしくお願いします',
'ごめいわくをおかけします|ご迷惑をおかけします',
'よろしくおねがいもうしあげます|よろしくお願い申し上げます',
'ごかくにんいただけますか|ご確認いただけますか',
'おしえてください|教えてください',
'おしえていただけますか|教えていただけますか',
'おへんじおまちしております|お返事お待ちしております',
'どうぞよろしくおねがいします|どうぞよろしくお願いします'
]){const [k,...v]=row.split('|');workWords[k]=[...new Set(v)]}
const grammarWords=new Set(['は','が','を','に','へ','と','で','も','の','から','まで','より','です','ます','でした','ました','ません','ない','なく','する','した','して','される','された','します','しました','ください','してください','している','していた','しています','していますか','ています','ている','ていた','ていました','って','っています','っている','っていた','っていました','ってください','てください','でいます','でいる','でいた','でいました','いたします','いたしました','ませんでした','なりました','なります','になりました','になっています','になります','こと','もの','ため','ので','なら','けど','ですが','でしょう','でしょうか','ですか','ですので','ながら','だけ','ほど','でも','また','そして','について','として','による','によって','にて','では','には','からの','までの','という','および','または']);
function convert(reading){
 const r=hira(String(reading).normalize('NFKC'));if(!r||r.length>300)return [];
 const host=dictionaryHost(),parts=host.NoggyMozc||[],extended=window.NoggyJoyo,nameParts=window.NoggyNames||[],memo=new Map();
 function words(k){
   if(memo.has(k))return memo.get(k);
   const costs=new Map(),add=(v,c)=>{if(typeof v==='string'&&v!==k&&v!==kata(k)&&c<(costs.get(v)??Infinity))costs.set(v,c)};
   for(const [i,v] of (commonShortWords[k]||[]).entries())add(v,1800+i*100);
   for(const v of workWords[k]||[])add(v,3100);
   for(const v of dictionary[k]||[])add(v,3900);
   for(const part of parts){const line=mozcLine(part.data,k);if(line)for(let i=0;i+1<line.length;i+=2)add(line[i],Number(line[i+1]))}
   for(const v of extended?.words?.[k]||[])add(v,5950);
   const result=[...costs].sort((a,b)=>a[1]-b[1]).slice(0,48);memo.set(k,result);return result
 }
 const nameWords=(kind,k)=>[...new Set(nameParts.filter(x=>x.kind===kind).flatMap(x=>x.entries[k]||[]))],surnames=nameWords('surname',r),given=nameWords('given',r);
 const exact=words(r).map(x=>x[0]),options=[...exact,...surnames.slice(0,36),...given.slice(0,48)];
 // Multiple bounded sentence candidates, using weighted dictionary edges and
 // unconverted particles/inflections; never enumerate the full Cartesian product.
 if(r.length>=3&&r.length<=80&&!exact.length){
  const beam=Array.from({length:r.length+1},()=>[]);beam[r.length]=[{cost:0,text:'',changed:false}];
  for(let i=r.length-1;i>=0;i--){
   const possible=new Map(),push=(prefix,score,j,changed)=>{for(const tail of beam[j]){const text=prefix+tail.text,cost=score+tail.cost,old=possible.get(text);if(!old||cost<old.cost)possible.set(text,{text,cost,changed:changed||tail.changed})}};
   push(r[i],2.8,i+1,false);
   for(let j=i+1;j<=Math.min(r.length,i+18);j++){
     const k=r.slice(i,j),len=j-i;
     if(grammarWords.has(k))push(k,.65+len*.04,j,false);
     if(len<2||j===r.length&&i===0)continue;
     for(const [v,cost] of words(k).slice(0,3)){
       // Avoid changing standalone particles into unrelated homophones.
       if(grammarWords.has(k)&&len<=2)continue;
       push(v,1.55+cost/2000-.55*Math.min(len,10),j,true)
     }
   }
   beam[i]=[...possible.values()].sort((a,b)=>a.cost-b.cost).slice(0,6)
  }
  options.push(...beam[0].filter(x=>x.changed).map(x=>x.text));
 }
 // Keep full-name combinations available without unbounded combinations.
 if(r.length>=3&&r.length<=24){const splits=[];for(let i=1;i<r.length;i++){const ss=nameWords('surname',r.slice(0,i)),gg=nameWords('given',r.slice(i));if(ss.length&&gg.length)splits.push({ss,gg,i})}splits.sort((a,b)=>Math.abs(a.i-r.length/2)-Math.abs(b.i-r.length/2));const combined=[];for(let rank=0;rank<20&&combined.length<40;rank++)for(const {ss,gg} of splits){for(let si=0;si<=rank&&si<ss.length;si++){const gi=rank-si;if(gi<gg.length&&combined.length<40)combined.push(ss[si]+gg[gi])}}options.push(...combined)}
 options.push(...(extended?.kanji?.[r]||[]));return [...new Set([...options.slice(0,120),r,kata(r)])]
}

const settingsKey='noggy.flick.settings.v1',learnKey='noggy.flick.history.v1',userDictKey='noggy.flick.dictionary.v1',savedKey='noggy.flick.saved.v1';
const defaults={theme:'dark',key:'#393939',background:'#191919',pressed:'#252525',current:'#252525',size:100,height:100,radius:11,gap:100,learn:true};
function readLocal(key,fallback){try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}}
function writeLocal(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
function clamp(v,min,max,fallback){return Number.isFinite(Number(v))?Math.max(min,Math.min(max,Number(v))):fallback}
function cleanSettings(v={}){if(!v||typeof v!=='object')v={};const hex=(s,d)=>typeof s==='string'&&/^#[0-9a-f]{6}$/i.test(s)?s:d;return {theme:['dark','light','system','custom'].includes(v.theme)?v.theme:'dark',key:hex(v.key,defaults.key),background:hex(v.background,defaults.background),pressed:hex(v.pressed,autoPressedColor(hex(v.key,defaults.key))),current:hex(v.current,shade(hex(v.key,defaults.key),.8)),size:clamp(v.size,85,125,100),height:clamp(v.height,85,125,100),radius:clamp(v.radius,5,18,11),gap:clamp(v.gap,75,130,100),learn:v.learn!==false}}
let keyboardSettings=cleanSettings(readLocal(settingsKey,defaults));
const latinCaseKey='noggy.flick.latinCase.v1';
let lastLatinUpper=readLocal(latinCaseKey,false)===true;
function readingKey(s){return hira(String(s).normalize('NFKC')).trim()}
function userWords(){const rows=readLocal(userDictKey,[]);return Array.isArray(rows)?rows.filter(x=>Array.isArray(x)&&x.length===2&&typeof x[0]==='string'&&typeof x[1]==='string'&&x[0]&&x[1]).slice(0,1000):[]}
function recentRows(){const rows=readLocal(learnKey,[]);return Array.isArray(rows)?rows.filter(x=>Array.isArray(x)&&x.length===2&&typeof x[0]==='string'&&Array.isArray(x[1])).slice(0,1000):[]}
function historyKey(mode,raw){return (mode==='kana'||mode==='kata'?'kana:'+readingKey(raw):mode+':'+raw)}
function rankCandidates(mode,raw,list){const key=historyKey(mode,raw),registered=mode==='kana'||mode==='kata'?userWords().filter(x=>x[0]===readingKey(raw)).map(x=>x[1]):[];const all=[...new Set([...registered,...list])];const recent=keyboardSettings.learn?recentRows().find(x=>x[0]===key)?.[1]||[]:[];return [...new Set([...recent.filter(x=>typeof x==='string'&&x.length<=300&&x.length>0).slice(0,8),...all])]}
function learnCandidate(mode,raw,chosen){if(!keyboardSettings.learn||!raw||raw.length>300||chosen.length>300)return;const key=historyKey(mode,raw),rows=recentRows(),old=rows.find(x=>x[0]===key)?.[1]||[];writeLocal(learnKey,[[key,[...new Set([chosen,...old])].slice(0,8)],...rows.filter(x=>x[0]!==key)].slice(0,1000))}
function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))}
function luminance(hex){return rgb(hex).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0)}
function contrastText(hex){return luminance(hex)>.179?'#151515':'#ffffff'}
function shade(hex,factor){return '#'+rgb(hex).map(x=>Math.round(x*factor).toString(16).padStart(2,'0')).join('')}
function autoPressedColor(key){return luminance(key)<.012?'#000000':shade(key,.72)}
function themeColors(s,systemDark=window.matchMedia?.('(prefers-color-scheme: dark)')?.matches??true){const theme=s.theme==='system'?(systemDark?'dark':'light'):s.theme;if(theme==='light')return {background:'#d1d5db',key:'#ffffff',pressed:'#aeb4be',current:'#aeb4be',currentPressed:'#929aa6',popup:'#ffffff',footer:'#c1c7d0'};if(theme==='dark')return {background:'#191919',key:'#393939',pressed:'#252525',current:'#252525',currentPressed:'#181818',popup:'#414141',footer:'#292929'};const pressed=s.pressed||autoPressedColor(s.key);return {background:s.background,key:s.key,pressed,current:s.current||shade(s.key,.8),currentPressed:pressed,popup:pressed,footer:s.background}}
function applyKeyboardTheme(node,s=keyboardSettings){const p=themeColors(s);for(const [k,v] of Object.entries(p))node.style.setProperty('--nf-'+k,v);for(const k of ['background','key','pressed','current','currentPressed','popup','footer'])node.style.setProperty('--nf-'+k+'Text',contrastText(p[k]));node.style.setProperty('--nf-size',s.size/100);node.style.setProperty('--nf-height',s.height/100);node.style.setProperty('--nf-radius',s.radius+'px');node.style.setProperty('--nf-spacing',s.gap/100)}

let session=null;
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}
function css(){if(document.getElementById('noggy-flick-css'))return;const style=el('style');style.id='noggy-flick-css';style.textContent=
'.nf-dialog{box-sizing:border-box;position:fixed;inset:auto 0 0 0;margin:0 auto;width:min(100%,720px);max-width:100%;max-height:calc(100dvh - 4px);padding:9px 12px max(10px,env(safe-area-inset-bottom));border:1px solid #c2d6d8;border-radius:18px 18px 0 0;background:#edf3f3;color:#17343e;overflow:auto;box-shadow:0 -8px 35px #17343e2b;font:14px system-ui,-apple-system,sans-serif;overscroll-behavior:contain}.nf-dialog::backdrop{background:#17343e44}.nf-head,.nf-actions,.nf-modes{display:flex;gap:6px;align-items:center}.nf-head{justify-content:space-between;margin-bottom:6px}.nf-head strong{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nf-dialog button{box-sizing:border-box;min-width:0;min-height:35px;padding:5px 8px;border:1px solid #c3d6d7;background:#fff;color:#17343e;border-radius:9px;font:inherit;cursor:pointer;-webkit-user-select:none;user-select:none;touch-action:manipulation}.nf-dialog button:active,.nf-dialog button.nf-active{background:#d5e9e7}.nf-dialog .nf-preview{box-sizing:border-box;display:block;resize:none;min-height:0;width:100%;height:54px;padding:7px 9px;margin:0 0 5px;border:1px solid #bed1d3;border-radius:9px;background:#fff;color:#17343e;font:18px/1.35 system-ui,sans-serif;white-space:pre-wrap;overflow:auto;user-select:text;-webkit-user-select:text}.nf-actions{margin-bottom:5px}.nf-modes{flex:1;min-width:0}.nf-modes button{flex:1;font-size:12px;padding:3px;min-height:30px}.nf-actions>button{min-height:30px;padding:3px 10px}.nf-candidates{display:flex;gap:4px;min-height:34px;margin:0 0 5px;overflow-x:auto;align-items:stretch;scrollbar-width:thin}.nf-candidates button{white-space:nowrap;min-height:32px;padding:4px 12px;font-size:14px}.nf-candidates small{align-self:center;color:#657d83;font-size:11px}.nf-grid{display:grid;grid-template-columns:minmax(0,.84fr) repeat(3,minmax(0,1fr)) minmax(0,.9fr);grid-auto-rows:minmax(48px,auto);gap:5px}.nf-dialog .nf-key{position:relative;display:grid;place-items:center;min-height:53px;padding:0;touch-action:none;font-size:23px;font-weight:600;line-height:1}.nf-key small{position:absolute;color:#769096;font-size:10px;font-weight:500;pointer-events:none}.nf-key .nf-left{left:5px;top:50%;transform:translateY(-50%)}.nf-key .nf-top{top:3px;left:50%;transform:translateX(-50%)}.nf-key .nf-right{right:5px;top:50%;transform:translateY(-50%)}.nf-key .nf-bottom{bottom:3px;left:50%;transform:translateX(-50%)}.nf-dialog .nf-grid .nf-key.nf-active .nf-center{color:#fff}.nf-grid .nf-tool{font-size:14px;background:#dce9e9;font-weight:650}.nf-grid .nf-confirm{background:#37898b;color:white;border-color:#37898b}.nf-bottomline{display:flex;gap:5px;margin-top:5px}.nf-bottomline button{flex:1;font-size:12px;min-height:30px}.nf-note{font-size:10px;color:#60777d;margin:4px 0 0}.nf-dialog [hidden]{display:none!important}@media(orientation:landscape) and (max-height:540px){.nf-dialog{width:min(100%,740px);padding:5px 8px max(5px,env(safe-area-inset-bottom));border-radius:12px 12px 0 0}.nf-head{margin-bottom:3px}.nf-head button{min-height:27px;font-size:11px}.nf-dialog .nf-preview{height:35px;font-size:16px;padding:4px 7px;margin-bottom:3px}.nf-actions,.nf-candidates{margin-bottom:3px}.nf-grid{gap:3px;grid-auto-rows:minmax(35px,auto)}.nf-dialog .nf-key{min-height:38px;font-size:19px}.nf-grid .nf-tool{font-size:12px}.nf-bottomline{margin-top:3px}.nf-note{display:none}}@media(min-width:750px) and (min-height:541px){.nf-dialog{padding:12px 18px max(14px,env(safe-area-inset-bottom))}.nf-dialog .nf-key{min-height:68px;font-size:27px}.nf-key small{font-size:12px}.nf-grid{gap:7px}}.nf-head-actions{display:flex;gap:6px;flex:none}.nf-dialog .nf-done{background:#37898b;border-color:#37898b;color:#fff}.nf-dialog .nf-return{grid-row:3 / span 2;grid-column:5}.nf-dialog .nf-side{font-size:13px;padding:3px;background:#dce7e8;overflow-wrap:anywhere}.nf-dialog .nf-side:active{background:#c3dada}.nf-key .nf-left,.nf-key .nf-top,.nf-key .nf-right,.nf-key .nf-bottom{visibility:hidden}.nf-key.nf-active small{visibility:visible}.nf-input-area,.nf-key-area{min-width:0}.nf-candidates{overscroll-behavior-x:contain;touch-action:pan-x}.nf-dialog .nf-key.nf-active{z-index:1}@media(orientation:landscape) and (max-height:540px){.nf-dialog{width:min(100%,880px)}.nf-body{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:8px;align-items:start}.nf-dialog .nf-preview{height:80px}.nf-candidates{flex-wrap:wrap;max-height:112px;overflow-y:auto;overflow-x:hidden;touch-action:pan-y}.nf-dialog .nf-key{min-height:38px}.nf-bottomline button{min-height:27px}.nf-dialog .nf-side{font-size:10px}}';style.textContent+="\n.nf-dialog{width:min(100%,720px);padding:8px 8px max(8px,env(safe-area-inset-bottom));overflow:auto}\n.nf-key-area{background:#191919;border-radius:22px;padding:8px;box-sizing:border-box;color:white}\n.nf-grid{--nf-gap:6px;grid-template-columns:repeat(5,minmax(0,1fr));grid-template-rows:repeat(4,minmax(44px,1fr));grid-auto-rows:auto;gap:var(--nf-gap);isolation:isolate;overflow:visible}\n.nf-dialog .nf-grid .nf-key{min-height:48px;background:#393939;color:#fff;border:0;border-radius:11px;font-weight:650;font-size:22px;overflow:visible;touch-action:none;padding:2px}\n.nf-dialog .nf-grid .nf-side{font-size:clamp(11px,3.7vw,17px)}\n.nf-dialog .nf-grid .nf-mode-current{background:#252525}\n.nf-dialog .nf-grid .nf-latin{font-size:clamp(12px,4vw,18px);letter-spacing:.04em}\n.nf-dialog .nf-grid .nf-number .nf-center{display:flex;flex-direction:column;align-items:center;gap:2px}\n.nf-key .nf-hint{position:static;visibility:visible!important;transform:none;color:#d9d9d9;font-size:11px;line-height:1.1}\n.nf-dialog .nf-grid .nf-return{grid-row:3 / span 2;grid-column:5;font-size:17px;background:#393939;color:#fff}\n.nf-dialog .nf-grid .nf-key.nf-active{z-index:10;background:#393939;color:white}\n.nf-grid.nf-flicking>.nf-key:not(.nf-active){color:#9a9a9a}\n.nf-flick-overlay{position:absolute;inset:0;pointer-events:none;z-index:20;overflow:visible}\n.nf-flick-cell{position:absolute;width:calc(100% + var(--nf-gap));height:calc(100% + var(--nf-gap));left:calc(var(--nf-gap) / -2);top:calc(var(--nf-gap) / -2);display:grid;place-items:center;background:#505050;color:white;font-size:clamp(22px,6vw,32px);font-weight:650;border-radius:0;box-sizing:border-box}\n.nf-flick-cell[data-dir=\"1\"]{transform:translateX(-100%);border-radius:10px 0 0 10px}\n.nf-flick-cell[data-dir=\"2\"]{transform:translateY(-100%);border-radius:10px 10px 0 0}\n.nf-flick-cell[data-dir=\"3\"]{transform:translateX(100%);border-radius:0 10px 10px 0}\n.nf-flick-cell[data-dir=\"4\"]{transform:translateY(100%);border-radius:0 0 10px 10px}\n.nf-flick-cell.nf-selected{background:#3988ed;color:#fff}\n.nf-candidate-row{display:flex;align-items:stretch;gap:4px;min-height:42px;margin-bottom:6px}\n.nf-candidate-row .nf-candidates{flex:1;margin:0;min-width:0;min-height:42px;align-items:center;scrollbar-width:none}\n.nf-candidate-row .nf-candidates button{font-size:16px;color:#17343e;border:0;background:transparent;padding:6px 10px}\n.nf-candidate-row .nf-candidates button.nf-active{background:#d5e9e7}\n.nf-candidate-row .nf-expand{flex:none;width:35px;font-size:18px}\n.nf-candidates.nf-expanded{flex-wrap:wrap;max-height:130px;overflow-y:auto;overflow-x:hidden;touch-action:pan-y}\n.nf-key-area .nf-bottomline{margin-top:7px}\n.nf-dialog .nf-bottomline button{background:#292929;color:white;border:0;min-height:30px}\n.nf-key-area .nf-note{color:#b5b5b5}\n.nf-symbol-panel{margin-top:6px;display:flex;flex-wrap:wrap;gap:5px;max-height:140px;overflow:auto}\n.nf-dialog .nf-symbol-panel button{background:#393939;color:white;border:0;font-size:15px}\n.nf-dialog .nf-symbol-panel small{color:#ddd;align-self:center}\n@media(min-width:750px) and (min-height:541px){.nf-dialog .nf-grid .nf-key{min-height:58px;font-size:26px}.nf-dialog .nf-grid .nf-side,.nf-dialog .nf-grid .nf-latin{font-size:18px}.nf-grid{--nf-gap:7px}}\n@media(orientation:landscape) and (max-height:540px){.nf-dialog{width:min(100%,880px)}.nf-grid{--nf-gap:4px;grid-template-rows:repeat(4,minmax(32px,1fr))}.nf-dialog .nf-grid .nf-key{min-height:34px;font-size:18px}.nf-dialog .nf-grid .nf-side,.nf-dialog .nf-grid .nf-latin{font-size:12px}.nf-flick-cell{font-size:21px}.nf-key-area{padding:5px}.nf-dialog .nf-grid .nf-return{font-size:14px}.nf-key .nf-hint{font-size:9px}}\n";style.textContent+=".nf-key-area .nf-candidate-row .nf-candidates button{color:white}.nf-key-area .nf-candidate-row .nf-candidates button.nf-active{background:#444}.nf-key-area .nf-expand{background:#292929;color:#fff;border:0}.nf-key-area .nf-candidates:not(.nf-expanded){flex-wrap:nowrap;max-height:42px;overflow-x:auto;overflow-y:hidden;touch-action:pan-x}.nf-key-area .nf-candidates.nf-expanded{align-content:start}.nf-key-area .nf-candidate-row{position:relative;z-index:0}.nf-key-area .nf-grid{z-index:1;position:relative}.nf-key-area .nf-grid .nf-key.nf-side .nf-center{font-size:inherit}";style.textContent+=".nf-dialog .nf-grid .nf-key.nf-active{background:#252525}\n.nf-flick-cell{background:#414141;color:white;border-radius:11px;box-shadow:none;width:calc(100% + var(--nf-gap));height:calc(100% + var(--nf-gap));font-weight:650}\n.nf-flick-cell[data-dir=\"1\"]{transform:translateX(-100%);border-radius:11px;clip-path:polygon(0 0,88% 0,100% 50%,88% 100%,0 100%)}\n.nf-flick-cell[data-dir=\"2\"]{transform:translateY(-100%);border-radius:11px;clip-path:polygon(0 0,100% 0,100% 88%,50% 100%,0 88%)}\n.nf-flick-cell[data-dir=\"3\"]{transform:translateX(100%);border-radius:11px;clip-path:polygon(12% 0,100% 0,100% 100%,12% 100%,0 50%)}\n.nf-flick-cell[data-dir=\"4\"]{transform:translateY(100%);border-radius:11px;clip-path:polygon(0 12%,50% 0,100% 12%,100% 100%,0 100%)}";style.textContent+="\n.nf-dialog .nf-preview{display:block;white-space:pre-wrap;overflow-wrap:anywhere;word-break:normal;overflow-x:hidden;overflow-y:auto;text-align:left;cursor:text;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:pan-y;overscroll-behavior:contain}\n.nf-preview .nf-composing{text-decoration-line:underline;text-decoration-color:#3988ed;text-decoration-thickness:2px;text-underline-offset:3px;text-decoration-skip-ink:none}\n.nf-preview .nf-caret{display:inline-block;width:0;height:1.1em;border-left:2px solid #3988ed;vertical-align:-.16em;pointer-events:none;box-sizing:content-box;margin-right:-2px}\n";style.textContent+=".nf-dialog .nf-grid .nf-key.nf-tool:active,.nf-dialog .nf-grid .nf-key.nf-tool.nf-pressed,.nf-dialog .nf-grid .nf-key.nf-tool.nf-active{background:#252525;color:#fff;transition:none}.nf-dialog .nf-grid .nf-key.nf-tool{-webkit-tap-highlight-color:transparent}";style.textContent+=".nf-dialog .nf-grid .nf-key.nf-tool.nf-mode-current:active,.nf-dialog .nf-grid .nf-key.nf-tool.nf-mode-current.nf-pressed{background:#181818}\n.nf-backspace svg{display:block;width:28px;height:24px;margin:auto;pointer-events:none}\n.nf-backspace .nf-delete-outline{fill:none;stroke:#fff;stroke-width:2;stroke-linejoin:round}\n.nf-backspace .nf-delete-cross{fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round}\n.nf-backspace:active .nf-delete-outline,.nf-backspace.nf-active .nf-delete-outline,.nf-backspace.nf-pressed .nf-delete-outline{fill:#fff}\n.nf-backspace:active .nf-delete-cross,.nf-backspace.nf-active .nf-delete-cross,.nf-backspace.nf-pressed .nf-delete-cross{stroke:#252525}";style.textContent+=".nf-dialog .nf-preview{touch-action:none;position:relative;padding-top:12px;padding-bottom:15px;min-height:54px;line-height:1.55;-webkit-tap-highlight-color:transparent}\n.nf-preview .nf-pending{text-decoration:underline;text-decoration-color:#929da5;text-decoration-thickness:1px;text-underline-offset:3px;text-decoration-skip-ink:none}\n.nf-preview .nf-selected-text{background:rgba(57,136,237,.28)}\n.nf-preview .nf-selection-anchor{display:inline-block;width:0;height:1em;vertical-align:-.13em;position:relative;z-index:2}\n.nf-preview .nf-selection-handle{position:absolute;width:28px;height:32px;left:-14px;touch-action:none;cursor:ew-resize;z-index:2}\n.nf-preview .nf-selection-handle:before{content:'';position:absolute;width:2px;height:19px;left:13px;background:#3988ed}\n.nf-preview .nf-selection-handle:after{content:'';position:absolute;width:9px;height:9px;left:9.5px;border-radius:50%;background:#3988ed}\n.nf-preview .nf-selection-start{bottom:0}.nf-preview .nf-selection-start:before{bottom:0}.nf-preview .nf-selection-start:after{bottom:18px}\n.nf-preview .nf-selection-end{top:0}.nf-preview .nf-selection-end:before{top:0}.nf-preview .nf-selection-end:after{top:18px}";style.textContent+="\n.nf-dialog .nf-key-area{background:var(--nf-background,#191919);color:var(--nf-backgroundText,#fff)}\n.nf-dialog .nf-grid{--nf-gap:calc(6px * var(--nf-spacing,1));grid-template-rows:repeat(4,minmax(calc(44px * var(--nf-height,1)),1fr))}\n.nf-dialog .nf-grid .nf-key{background:var(--nf-key,#393939);color:var(--nf-keyText,#fff);border-radius:var(--nf-radius,11px);min-height:calc(48px * var(--nf-height,1));font-size:calc(22px * var(--nf-size,1))}\n.nf-dialog .nf-grid .nf-side,.nf-dialog .nf-grid .nf-latin{font-size:calc(clamp(11px,3.7vw,17px) * var(--nf-size,1))}\n.nf-dialog .nf-grid .nf-return{font-size:calc(17px * var(--nf-size,1))}\n.nf-dialog .nf-grid .nf-mode-current{background:var(--nf-current,#252525);color:var(--nf-currentText,#fff)}\n.nf-dialog .nf-grid .nf-key.nf-active,.nf-dialog .nf-grid .nf-key.nf-tool:active,.nf-dialog .nf-grid .nf-key.nf-tool.nf-pressed,.nf-dialog .nf-grid .nf-key.nf-tool.nf-active{background:var(--nf-pressed,#252525);color:var(--nf-pressedText,#fff)}\n.nf-dialog .nf-grid .nf-key.nf-tool.nf-mode-current:active,.nf-dialog .nf-grid .nf-key.nf-tool.nf-mode-current.nf-pressed{background:var(--nf-currentPressed,#181818);color:var(--nf-currentPressedText,#fff)}\n.nf-dialog .nf-grid .nf-key.nf-active .nf-center{color:inherit}\n.nf-dialog .nf-key .nf-hint{color:inherit;opacity:.82}\n.nf-dialog .nf-flick-cell{background:var(--nf-popup,#414141);color:var(--nf-popupText,#fff);font-size:calc(clamp(22px,6vw,32px) * var(--nf-size,1))}\n.nf-dialog .nf-key-area .nf-candidate-row .nf-candidates button{color:var(--nf-backgroundText,#fff)}\n.nf-dialog .nf-key-area .nf-candidate-row .nf-candidates button.nf-active{background:var(--nf-key,#444);color:var(--nf-keyText,#fff)}\n.nf-dialog .nf-key-area .nf-expand,.nf-dialog .nf-bottomline button{background:var(--nf-footer,#292929);color:var(--nf-footerText,#fff)}\n.nf-dialog .nf-key-area .nf-note,.nf-dialog .nf-symbol-panel small{color:var(--nf-backgroundText,#fff);opacity:.75}\n.nf-dialog .nf-symbol-panel button{background:var(--nf-key,#393939);color:var(--nf-keyText,#fff)}\n.nf-backspace .nf-delete-outline,.nf-backspace .nf-delete-cross{stroke:currentColor}\n.nf-backspace:active .nf-delete-outline,.nf-backspace.nf-active .nf-delete-outline,.nf-backspace.nf-pressed .nf-delete-outline{fill:currentColor}\n.nf-backspace:active .nf-delete-cross,.nf-backspace.nf-active .nf-delete-cross,.nf-backspace.nf-pressed .nf-delete-cross{stroke:var(--nf-pressed,#252525)}\n@media(min-width:750px) and (min-height:541px){.nf-dialog .nf-grid{--nf-gap:calc(7px * var(--nf-spacing,1))}.nf-dialog .nf-grid .nf-key{min-height:calc(58px * var(--nf-height,1));font-size:calc(26px * var(--nf-size,1))}.nf-dialog .nf-grid .nf-side,.nf-dialog .nf-grid .nf-latin{font-size:calc(18px * var(--nf-size,1))}}\n@media(orientation:landscape) and (max-height:540px){.nf-dialog .nf-grid{--nf-gap:calc(4px * var(--nf-spacing,1));grid-template-rows:repeat(4,minmax(calc(32px * var(--nf-height,1)),1fr))}.nf-dialog .nf-grid .nf-key{min-height:calc(34px * var(--nf-height,1));font-size:calc(18px * var(--nf-size,1))}.nf-dialog .nf-grid .nf-side,.nf-dialog .nf-grid .nf-latin{font-size:calc(12px * var(--nf-size,1))}.nf-dialog .nf-grid .nf-return{font-size:calc(14px * var(--nf-size,1))}}\n.nf-dialog.nf-settings{inset:0;margin:auto;width:min(94vw,560px);max-height:90dvh;border-radius:16px;padding:14px;background:#f8fbfb;overflow:auto}\n.nf-settings h2{font-size:19px;margin:0}.nf-settings h3{font-size:14px;margin:16px 0 7px}.nf-settings p{font-size:12px;line-height:1.5;margin:6px 0}.nf-settings .nf-settings-row{display:flex;gap:8px;align-items:center;margin:8px 0}.nf-settings .nf-settings-row>label{flex:1;min-width:0}.nf-settings select,.nf-settings input:not([type=checkbox]){box-sizing:border-box;min-width:0;max-width:100%;font:inherit;color:#17343e;background:white;border:1px solid #c3d6d7;border-radius:7px;padding:6px}.nf-settings input[type=range]{flex:1;min-width:70px;padding:0;accent-color:#37898b}.nf-settings input[type=color]{width:58px;height:36px;padding:3px}.nf-settings .nf-dict-row{display:flex;gap:6px;align-items:center;border-bottom:1px solid #dce7e7;padding:5px 0}.nf-settings .nf-dict-row span{flex:1;min-width:0;overflow-wrap:anywhere}.nf-settings .nf-dict-list{max-height:180px;overflow:auto}.nf-settings .nf-dict-input{display:flex;gap:5px;margin:5px 0}.nf-settings .nf-dict-input input{flex:1;width:0}.nf-settings .nf-mini-grid{grid-template-rows:auto}.nf-settings .nf-mini-grid .nf-key{grid-row:auto;grid-column:auto}.nf-settings .nf-setting-tabs{display:flex;gap:5px;margin:12px 0}.nf-settings .nf-setting-tabs button{flex:1}.nf-settings .nf-setting-tabs button[aria-pressed=true]{background:#d5e9e7;border-color:#37898b}.nf-settings .nf-status{min-height:18px;color:#286f70}.nf-settings .nf-danger{color:#a23c3c}.nf-settings .nf-settings-footer{display:flex;justify-content:flex-end;gap:6px;margin-top:12px}\n.app-header #openKeyboardSettings,.factor-heading #openKeyboardSettings{display:inline-flex;align-items:center;justify-content:center;gap:4px;flex:none;min-height:34px;padding:5px 7px;font-size:11px;border-radius:9px;background:#f4f8f8;color:#37898b;border:1px solid #d9e5e5;white-space:nowrap}.app-header #openKeyboardSettings svg,.factor-heading #openKeyboardSettings svg{width:17px;height:17px;flex:none}.app-header #openKeyboardSettings:active,.factor-heading #openKeyboardSettings:active{background:#d9ebea}\n@media(max-width:900px){.app-header #openKeyboardSettings span{display:none}.app-header #openKeyboardSettings{min-width:34px;padding:5px}}\n@media(max-width:430px){.app-header #openInkTraining span{display:none}.app-header #openInkTraining{padding:5px!important;min-width:30px}.app-header #openKeyboardSettings{min-width:30px;padding:4px}.app-header .app-brand{min-width:0;overflow:hidden}.app-header .app-brand strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.app-header .project-header-actions{gap:3px}.factor-heading #openKeyboardSettings span{display:none}}\n@media(max-width:340px){.app-header .app-brand strong span{display:none}.app-header #openKeyboardSettings{min-width:27px}}\n";style.textContent+=".nf-dialog.nf-settings .nf-mini-grid{grid-template-rows:auto}.nf-dialog.nf-settings .nf-mini-grid .nf-key{cursor:default}.nf-dialog .nf-grid .nf-key.nf-active .nf-center{color:inherit}.nf-dialog .nf-grid.nf-flicking>.nf-key:not(.nf-active){opacity:.65}";style.textContent+=".nf-dialog:not(.nf-settings) .nf-preview{height:84px;min-height:84px;padding-top:13px;padding-bottom:16px;margin-bottom:8px}\n.nf-dialog:not(.nf-settings),.nf-dialog .nf-candidates,.nf-dialog .nf-symbol-panel{overscroll-behavior:contain}\n.nf-dialog:not(.nf-settings) .nf-bottomline button{flex:1}\n@media(min-width:750px) and (min-height:541px){.nf-dialog:not(.nf-settings) .nf-preview{height:94px;min-height:94px}}\n@media(orientation:landscape) and (max-height:540px){.nf-dialog:not(.nf-settings) .nf-preview{height:104px;min-height:84px}}\n";style.textContent+="/* Leave room for the user's fingertip and the 28px selection-handle step at either text boundary. */\n.nf-dialog:not(.nf-settings) .nf-preview{padding-left:36px;padding-right:36px}";style.textContent+="\n.nf-dialog .nf-input-area{position:relative}\n.nf-dialog .nf-edit-menu{position:absolute;z-index:40;display:flex;flex-wrap:wrap;align-items:center;gap:0;padding:2px;border:1px solid #555;background:#292929;color:white;border-radius:11px;box-shadow:0 3px 12px #0004;box-sizing:border-box;width:max-content;max-width:100%;white-space:nowrap;touch-action:manipulation}\n.nf-dialog .nf-edit-menu button{background:transparent;color:white;border:0;border-radius:7px;min-height:36px;padding:5px 8px;font-size:13px;white-space:nowrap}\n.nf-dialog .nf-edit-menu button+button{border-left:1px solid #555}\n.nf-dialog .nf-edit-menu button:active{background:#484848}\n.nf-dialog .nf-edit-menu button:disabled{opacity:.38}\n.nf-dialog .nf-edit-menu .nf-local-paste{font-size:11px}\n.nf-dialog .nf-clipboard-status{position:absolute;z-index:41;left:8px;right:8px;bottom:2px;font-size:11px;line-height:1.4;padding:5px 8px;border-radius:7px;background:#17343e;color:white;pointer-events:none;white-space:normal}\n";style.textContent+="\n/* Candidates must never flex-shrink into overlapping glyphs. */\n.nf-dialog .nf-key-area .nf-candidate-row{min-width:0;gap:6px;align-items:stretch}\n.nf-dialog .nf-key-area .nf-candidate-row .nf-candidates{box-sizing:border-box;display:flex;flex:1 1 0;min-width:0;gap:5px;padding:3px 2px;align-items:center;scrollbar-width:none}\n.nf-dialog .nf-key-area .nf-candidate-row .nf-candidates:not(.nf-expanded){flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;max-height:48px;min-height:48px;touch-action:pan-x}\n.nf-dialog .nf-key-area .nf-candidate-row .nf-candidates>button{box-sizing:border-box;flex:0 0 auto;width:auto;min-width:44px;max-width:none;min-height:38px;height:auto;padding:6px 12px;border:1px solid color-mix(in srgb,var(--nf-backgroundText,#fff) 18%,transparent);border-radius:7px;background:var(--nf-footer,#292929);color:var(--nf-footerText,#fff);font-size:16px;font-weight:550;line-height:1.35;white-space:nowrap;overflow:visible;text-align:center;word-break:normal;letter-spacing:normal}\n.nf-dialog .nf-key-area .nf-candidate-row .nf-candidates>button.nf-active{background:var(--nf-key,#393939);color:var(--nf-keyText,#fff);border-color:var(--nf-keyText,#fff)}\n.nf-dialog .nf-key-area .nf-candidate-row .nf-candidates.nf-expanded{flex-wrap:wrap;align-content:flex-start;align-items:stretch;max-height:min(220px,28dvh);min-height:48px;overflow-x:hidden;overflow-y:auto;touch-action:pan-y}\n.nf-dialog .nf-key-area .nf-candidate-row .nf-candidates.nf-expanded>button{max-width:100%;white-space:normal;overflow-wrap:anywhere}\n.nf-dialog .nf-key-area .nf-candidate-row .nf-expand{flex:0 0 36px;min-width:36px;width:36px;min-height:42px;align-self:flex-start;border:1px solid color-mix(in srgb,var(--nf-backgroundText,#fff) 18%,transparent);border-radius:7px}\n.nf-dialog .nf-key-area .nf-candidate-row .nf-expand[hidden]{display:none!important}\n@media(orientation:landscape) and (max-height:540px){.nf-dialog .nf-key-area .nf-candidate-row .nf-candidates.nf-expanded{max-height:104px}.nf-dialog .nf-key-area .nf-candidate-row .nf-candidates:not(.nf-expanded){min-height:42px;max-height:42px}.nf-dialog .nf-key-area .nf-candidate-row .nf-candidates>button{min-height:34px;padding-block:4px}.nf-dialog .nf-key-area .nf-candidate-row .nf-expand{min-height:36px}}\n";style.textContent+="\n.nf-dialog .nf-grid .nf-key:active,.nf-dialog .nf-grid .nf-key.nf-pressed{background:var(--nf-pressed,#252525);color:var(--nf-pressedText,#fff)}\n.nf-dialog .nf-grid .nf-key:is(:active,.nf-active,.nf-pressed) .nf-center{color:inherit}\n.nf-dialog .nf-key-area .nf-symbol-panel button:active,.nf-dialog .nf-key-area .nf-candidate-row .nf-candidates>button:active,.nf-dialog .nf-key-area .nf-candidate-row .nf-expand:active,.nf-dialog .nf-bottomline button:active{background:var(--nf-pressed,#252525);color:var(--nf-pressedText,#fff)}";style.textContent+=".nf-dialog .nf-grid .nf-key.nf-caps-locked{background:var(--nf-pressed,#252525);color:var(--nf-pressedText,#fff);box-shadow:inset 0 0 0 2px #68bcb7;text-decoration:underline;text-underline-offset:3px}.nf-dialog .nf-grid .nf-case{touch-action:none;-webkit-touch-callout:none;user-select:none}";document.head.append(style)}

// Lock the document and its same-origin embedding documents, not the keyboard.
// Temporary stylesheet only: never overwrite the page's inline overflow styles.
function lockKeyboardPage(dialog){
  const releases=[];let active=true,w=window,observer=null,opened=false;
  const release=()=>{if(!active)return;active=false;observer?.disconnect();for(const cleanup of releases.reverse()){try{cleanup()}catch{}}};
  try{
    while(w){
      const win=w,doc=win.document,root=doc.documentElement,positions=new Map(),marked=[];
      // Release any stale lock in this document, including a same-origin iframe lock.
      const previous=doc.__noggyKeyboardUnlock;if(typeof previous==='function')previous();
      const point={x:win.scrollX,y:win.scrollY},allowed=node=>!!node&&node.nodeType===1&&doc===dialog.ownerDocument&&dialog.contains(node);
      const restore=()=>{for(const [node,p] of positions){if(!node.isConnected)continue;try{if(node.scrollLeft!==p.x)node.scrollLeft=p.x;if(node.scrollTop!==p.y)node.scrollTop=p.y}catch{}}try{if(win.scrollX!==point.x||win.scrollY!==point.y)win.scrollTo(point.x,point.y)}catch{}};
      const guard=e=>{if(active&&!allowed(e.target)&&e.cancelable)e.preventDefault()};
      let restoring=false;
      const scrollGuard=e=>{if(!active||restoring||allowed(e.target))return;restoring=true;try{restore()}finally{restoring=false}};
      const style=doc.createElement('style');style.textContent='[data-noggy-keyboard-scroll-lock]{overflow:hidden!important;overscroll-behavior:none!important}';
      const closeGuard=()=>release();
      releases.push(()=>{
        doc.removeEventListener('touchmove',guard,true);doc.removeEventListener('wheel',guard,true);doc.removeEventListener('scroll',scrollGuard,true);win.removeEventListener('scroll',scrollGuard,true);win.removeEventListener('pagehide',closeGuard);
        for(const node of marked)node.removeAttribute('data-noggy-keyboard-scroll-lock');
        style.remove();if(doc.__noggyKeyboardUnlock===release)delete doc.__noggyKeyboardUnlock;
        restore();
      });
      doc.__noggyKeyboardUnlock=release;
      for(const node of [root,doc.body,...doc.querySelectorAll('*')]){
        if(!node||allowed(node)||positions.has(node))continue;
        if(node===root||node===doc.body||node.scrollHeight>node.clientHeight+1||node.scrollWidth>node.clientWidth+1){
          positions.set(node,{x:node.scrollLeft,y:node.scrollTop});const cs=win.getComputedStyle(node);
          if(node===root||node===doc.body||/auto|scroll|overlay/.test(cs.overflowX+' '+cs.overflowY)){
            node.setAttribute('data-noggy-keyboard-scroll-lock','');marked.push(node)
          }
        }
      }
      doc.head.append(style);
      doc.addEventListener('touchmove',guard,{capture:true,passive:false});doc.addEventListener('wheel',guard,{capture:true,passive:false});doc.addEventListener('scroll',scrollGuard,true);win.addEventListener('scroll',scrollGuard,true);win.addEventListener('pagehide',closeGuard);
      restore();
      try{if(win.parent===win||!win.parent.document)break;w=win.parent}catch{break}
    }
    // Also recover if a dialog is removed or closed outside the normal finish path.
    observer=new MutationObserver(()=>{if(!dialog.isConnected||opened&&!dialog.open)release();else if(dialog.open)opened=true});
    observer.observe(dialog,{attributes:true,attributeFilter:['open']});
    if(dialog.parentNode)observer.observe(dialog.parentNode,{childList:true});
    return release;
  }catch(e){release();throw e}
}
function revealCandidate(container,button){if(!button)return;const a=container.getBoundingClientRect(),b=button.getBoundingClientRect();if(b.left<a.left)container.scrollLeft-=a.left-b.left;else if(b.right>a.right)container.scrollLeft+=b.right-a.right;if(b.top<a.top)container.scrollTop-=a.top-b.top;else if(b.bottom>a.bottom)container.scrollTop+=b.bottom-a.bottom}


// The fallback clipboard is shared only within this app's current browsing
// context, and is not written to localStorage.
let localClipboard='';
function appClipboard(value){try{const host=window.top;if(host&&host.location.origin===window.location.origin){if(value!==undefined)host.__noggyClipboard=String(value);return typeof host.__noggyClipboard==='string'?host.__noggyClipboard:''}}catch{}if(value!==undefined)localClipboard=String(value);return localClipboard}
function fallbackCopy(text,dialog){const previous=document.activeElement;const t=el('textarea','');t.value=text;t.readOnly=true;t.inputMode='none';t.setAttribute('aria-hidden','true');t.style.cssText='position:absolute;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px';dialog.append(t);try{t.focus({preventScroll:true});t.select();t.setSelectionRange(0,t.value.length);return !!document.execCommand?.('copy')}catch{return false}finally{t.remove();try{if(previous&&previous!==document.body&&previous.isConnected)previous.focus({preventScroll:true})}catch{}}}
async function copyToClipboard(text,dialog){appClipboard(text);try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return true}}catch{}return dialog.isConnected?fallbackCopy(text,dialog):false}

function open(target){
  if(!target?.isConnected||target.disabled||target.dataset.noggyJapanese!=='1')return false;
  if(session?.target===target&&session.dialog.open)return true;
  if(session)session.finish('cancel');
  css();const original=String(target.value??''),max=target.maxLength>=0?target.maxLength:Infinity,multiline=target.tagName==='TEXTAREA';let value=original,pos=value.length,mode='kana',upper=lastLatinUpper,capsLock=false,readingStart=pos,readingEnd=pos,selection=null,press=null,done=false,candidateIndex=-1,expanded=false,variantKey=null,spaceKey=null,returnKey=null;const history=[];
  const dialog=el('dialog','nf-dialog');dialog.dataset.noggyFlick='1';applyKeyboardTheme(dialog);dialog.setAttribute('aria-label','日本語フリックキーボード');
  const head=el('div','nf-head'),title=el('strong','',target.getAttribute('aria-label')||target.closest('label')?.textContent.trim().slice(0,45)||target.placeholder||'日本語入力');
  const btn=(txt,fn,cls='')=>{const b=el('button',cls,txt);b.type='button';b.onclick=fn;return b};
  const headActions=el('div','nf-head-actions');headActions.append(btn('キャンセル',()=>finish('cancel')),btn('完了',()=>finish('commit'),'nf-done'));head.append(title,headActions);
  // A rendered, non-editable text surface avoids invoking the OS keyboard or Scribble.
  const preview=el('div','nf-preview');preview.setAttribute('role','textbox');preview.setAttribute('aria-readonly','true');preview.setAttribute('aria-multiline',String(multiline));preview.setAttribute('aria-label','入力中の文字');
  const caret=el('span','nf-caret');caret.setAttribute('aria-hidden','true');
  const editMenu=el('div','nf-edit-menu'),clipboardStatus=el('div','nf-clipboard-status');
  editMenu.hidden=true;clipboardStatus.hidden=true;editMenu.setAttribute('role','group');editMenu.setAttribute('aria-label','テキスト編集');clipboardStatus.setAttribute('role','status');
  let menuVisible=false,clipboardBusy=false,clipboardEpoch=0,statusTimer=null;
  const selectButton=btn('選択',()=>selectNearCaret()),selectAllButton=btn('全選択',()=>{if(!clipboardBusy&&value.length)setSelection(0,value.length)}),cutButton=btn('カット',()=>copySelection(true)),copyButton=btn('コピー',()=>copySelection(false)),pasteButton=btn('ペースト',()=>pasteClipboard(false)),localPasteButton=btn('アプリ内ペースト',()=>pasteClipboard(true),'nf-local-paste');
  localPasteButton.hidden=true;editMenu.append(selectButton,selectAllButton,cutButton,copyButton,pasteButton,localPasteButton);
  // Keep the menu from focusing a native text field; click remains a real user
  // activation for browser clipboard permissions.
  editMenu.addEventListener('pointerdown',e=>{if(e.cancelable)e.preventDefault()});
  function notice(message){clearTimeout(statusTimer);clipboardStatus.textContent=message;clipboardStatus.hidden=!message;if(message)statusTimer=setTimeout(()=>{clipboardStatus.hidden=true},3200)}
  function hideEditMenu(){menuVisible=false;editMenu.hidden=true;localPasteButton.hidden=true}
  function placeEditMenu(){if(!menuVisible)return;editMenu.hidden=false;selectButton.hidden=!!selection;selectButton.disabled=!value.length||clipboardBusy;selectAllButton.disabled=!value.length||clipboardBusy||!!(selection&&selection.start===0&&selection.end===value.length);cutButton.disabled=copyButton.disabled=!selection||clipboardBusy;pasteButton.disabled=localPasteButton.disabled=clipboardBusy;const host=preview.parentElement;if(!host)return;const h=host.getBoundingClientRect(),p=preview.getBoundingClientRect(),m=editMenu.getBoundingClientRect();let mark=selection?preview.querySelector('.nf-selected-text'):caret;const rect=mark?.getBoundingClientRect()||p;const center=Math.max(p.left,Math.min(p.right,(rect.left+rect.right)/2));const w=m.width||210;let left=Math.max(0,Math.min(Math.max(0,h.width-w),center-h.left-w/2));const mh=m.height||42;let top=rect.top-h.top-mh-7;if(top<0)top=Math.min(Math.max(0,h.height-mh),Math.max(0,rect.bottom-h.top+7));editMenu.style.left=left+'px';editMenu.style.top=top+'px'}
  function showEditMenu(){menuVisible=true;localPasteButton.hidden=true;placeEditMenu()}
  function editSnapshot(){return {value,pos,start:selection?.start??null,end:selection?.end??null,readingStart,readingEnd,epoch:clipboardEpoch}}
  function matchesSnapshot(s){return !done&&s.epoch===clipboardEpoch&&s.value===value&&s.pos===pos&&s.start===(selection?.start??null)&&s.end===(selection?.end??null)&&s.readingStart===readingStart&&s.readingEnd===readingEnd}
  async function copySelection(cut){if(clipboardBusy||!selection)return;const s=editSnapshot(),text=value.slice(s.start,s.end);if(!text)return;clipboardBusy=true;placeEditMenu();let copied=false;try{copied=await copyToClipboard(text,dialog)}catch{}finally{clipboardBusy=false}
    if(!matchesSnapshot(s)){if(!done)placeEditMenu();return}
    if(cut){candidateIndex=-1;replace(s.start,s.end,'',s.start,s.start)}
    else hideEditMenu();
    notice(copied?(cut?'カットしました':'コピーしました'):(cut?'アプリ内にカットしました':'アプリ内にコピーしました'));placeEditMenu()
  }
  async function pasteClipboard(local=false){if(clipboardBusy)return;const s=editSnapshot();clipboardBusy=true;placeEditMenu();let text='',failed=false;try{if(local)text=appClipboard();else if(navigator.clipboard?.readText)text=await navigator.clipboard.readText();else failed=true}catch{failed=true}finally{clipboardBusy=false}
    if(!matchesSnapshot(s)){if(!done)placeEditMenu();return}
    if(failed){localPasteButton.hidden=!appClipboard();notice(appClipboard()?'端末のペーストが許可されていません。アプリ内ペーストを選べます。':'端末のペーストが許可されていません。');placeEditMenu();return}
    if(!text){notice('クリップボードに文字がありません。');placeEditMenu();return}
    const a=s.start??s.pos,b=s.end??s.pos;let input=String(text);if(!multiline)input=input.replace(/[\r\n]+/g,' ');if(value.length-(b-a)+input.length>max){notice('入力可能な文字数を超えています。');placeEditMenu();return}
    candidateIndex=-1;const end=a+input.length;replace(a,b,input,end,end);notice('ペーストしました')
  }
  const graphemeSegmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ja',{granularity:'grapheme'}):null;
  const wordSegmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ja',{granularity:'word'}):null;
  function boundaries(str=value){const out=[0];if(graphemeSegmenter){for(const x of graphemeSegmenter.segment(str))out.push(x.index+x.segment.length)}else{let i=0;for(const x of str){i+=x.length;out.push(i)}}return out}
  function snap(p){p=Math.max(0,Math.min(value.length,p));return boundaries().reduce((best,x)=>Math.abs(x-p)<Math.abs(best-p)?x:best,0)}
  function neighbor(p,dir){const bs=boundaries();return dir<0?bs.filter(x=>x<p).at(-1)??0:bs.find(x=>x>p)??value.length}
  function selectionAnchor(side){const anchor=el('span','nf-selection-anchor');const handle=el('span','nf-selection-handle nf-selection-'+side);handle.dataset.handle=side;handle.setAttribute('aria-hidden','true');anchor.append(handle);return anchor}
  function paintPreview(scrollCaret=true){
    if(selection){const {start,end}=selection;preview.replaceChildren(el('span','nf-committed',value.slice(0,start)),selectionAnchor('start'),el('span','nf-selected-text',value.slice(start,end)),selectionAnchor('end'),el('span','nf-committed',value.slice(end)))}
    else preview.replaceChildren(el('span','nf-committed',value.slice(0,readingStart)),el('span','nf-composing',value.slice(readingStart,pos)),caret,el('span','nf-pending',value.slice(pos,readingEnd)),el('span','nf-committed',value.slice(readingEnd)));
    preview.setAttribute('aria-valuetext',value);if(!selection&&scrollCaret){const box=preview.getBoundingClientRect(),mark=caret.getBoundingClientRect();if(box.height>0){if(mark.bottom>box.bottom-8)preview.scrollTop+=mark.bottom-box.bottom+8;else if(mark.top<box.top+8)preview.scrollTop-=box.top+8-mark.top}}
  }
  function previewPosition(x,y){try{let node,offset;const hit=document.caretRangeFromPoint?.(x,y);if(hit){node=hit.startContainer;offset=hit.startOffset}else{const p=document.caretPositionFromPoint?.(x,y);node=p?.offsetNode;offset=p?.offset}if(node&&preview.contains(node)){const range=document.createRange();range.selectNodeContents(preview);range.setEnd(node,offset);return snap(range.toString().length)}}catch{}
    let best=Infinity,answer=pos,base=0;for(const part of preview.children){const node=part.firstChild;if(!node||node.nodeType!==3)continue;const str=node.textContent,bs=boundaries(str);for(let i=1;i<bs.length;i++){const range=document.createRange();range.setStart(node,bs[i-1]);range.setEnd(node,bs[i]);for(const rect of range.getClientRects()){const dy=Math.max(rect.top-y,0,y-rect.bottom);for(const [xx,p] of [[rect.left,base+bs[i-1]],[rect.right,base+bs[i]]]){const score=dy*dy*9+(x-xx)*(x-xx);if(score<best){best=score;answer=p}}}}base+=str.length}return snap(answer)}
  function cursorTo(p){p=snap(p);hideEditMenu();if(!selection&&p===pos)return;clipboardEpoch++;selection=null;if(p<readingStart||p>readingEnd)readingStart=readingEnd=p;pos=p;candidateIndex=-1;refresh()}
  function wordAt(p){if(!value)return null;p=snap(p);const idx=p===value.length?neighbor(p,-1):p;if(wordSegmenter){const item=Array.from(wordSegmenter.segment(value)).find(x=>idx>=x.index&&idx<x.index+x.segment.length);if(item)return {start:item.index,end:item.index+item.segment.length}}
    const groups=/[\p{Script=Han}]+|[\p{Script=Hiragana}ー]+|[\p{Script=Katakana}ー]+|[A-Za-z0-9_]+|\s+|./gu;for(const m of value.matchAll(groups))if(idx>=m.index&&idx<m.index+m[0].length)return {start:m.index,end:m.index+m[0].length};return {start:idx,end:neighbor(idx,1)}}
  // The blank-space menu selects the word nearest the current caret;
  // the existing draggable selection handles then refine the range.
  function selectNearCaret(){if(clipboardBusy||!value.length||selection)return;const word=wordAt(pos);if(word)setSelection(word.start,word.end)}
  function setSelection(start,end){start=snap(start);end=snap(end);if(start>=end)return;clipboardEpoch++;selection={start,end};pos=end;readingStart=readingEnd=pos;candidateIndex=-1;expanded=false;refresh();showEditMenu()}
  function adjustHandle(side,p){if(!selection)return;p=snap(p);const {start,end}=selection;const next=side==='start'?{start:Math.min(p,neighbor(end,-1)),end}:{start,end:Math.max(p,neighbor(start,1))};if(next.start===start&&next.end===end)return;clipboardEpoch++;selection=next;pos=readingStart=readingEnd=next.end;paintPreview(false)}
  // Check actual glyph rectangles rather than caret hit-testing, which snaps
  // empty space to the nearest text boundary on Safari.
  function previewHitsText(x,y,target){const part=target?.closest?.('.nf-committed,.nf-composing,.nf-pending,.nf-selected-text');if(!part||!preview.contains(part)||!part.textContent)return false;try{const range=document.createRange();range.selectNodeContents(part);return Array.from(range.getClientRects()).some(r=>r.width>0&&r.height>0&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)}catch{return Array.from(part.getClientRects()).some(r=>r.width>0&&r.height>0&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)}}
  let previewPress=null,lastTap=null,holdTimer=null;
  function stopHold(){if(holdTimer!==null){clearTimeout(holdTimer);holdTimer=null}}
  function longPress(p){if(previewPress!==p||p.kind!=='tap'||done)return;holdTimer=null;p.kind='long';lastTap=null;const q=previewPosition(p.x,p.y);if(selection&&q>=selection.start&&q<=selection.end){showEditMenu();return}const hit=p.hitText&&value.length?wordAt(q):null;if(hit)setSelection(hit.start,hit.end);else{cursorTo(q);showEditMenu()}}
  // Relative dragging: start from the existing caret or selected boundary, never
  // from the hit-tested glyph under a finger. Blank space is a valid drag surface.
  function dragStep(kind,pointerType){return kind==='handle'?(pointerType==='pen'?22:28):(pointerType==='pen'?17:23)}
  function scrollHandleIntoView(side){const handle=preview.querySelector('.nf-selection-'+side);const anchor=handle?.parentElement;if(!anchor)return;const box=preview.getBoundingClientRect(),mark=anchor.getBoundingClientRect();if(mark.bottom>box.bottom-12)preview.scrollTop+=mark.bottom-box.bottom+12;else if(mark.top<box.top+12)preview.scrollTop-=box.top+12-mark.top}
  preview.addEventListener('pointerdown',e=>{if(e.button!==0||previewPress||press||done)return;e.preventDefault();const handle=e.target?.closest?.('.nf-selection-handle');const side=handle?.dataset.handle;previewPress={id:e.pointerId,x:e.clientX,y:e.clientY,kind:side?'handle':'tap',side,hadSelection:!!selection,scroll:preview.scrollTop,pointerType:e.pointerType,anchorX:e.clientX,started:false,hitText:previewHitsText(e.clientX,e.clientY,e.target)};if(side){lastTap=null;hideEditMenu()}else{const p=previewPress;holdTimer=setTimeout(()=>longPress(p),500)}try{preview.setPointerCapture(e.pointerId)}catch{}});
  function relativeDrag(p,x){const step=dragStep(p.kind,p.pointerType);let delta=x-p.anchorX;const count=Math.floor(Math.abs(delta)/step);if(!count)return;const dir=Math.sign(delta);p.anchorX+=dir*count*step;const bs=boundaries(),current=p.kind==='handle'?selection?.[p.side]:pos;if(current==null)return;const index=bs.indexOf(current);if(index<0)return;const min=p.kind==='handle'&&p.side==='end'?bs.indexOf(selection.start)+1:0,max=p.kind==='handle'&&p.side==='start'?bs.indexOf(selection.end)-1:bs.length-1;const target=bs[Math.max(min,Math.min(max,index+dir*count))];if(target===current)return;if(p.kind==='handle'){adjustHandle(p.side,target);scrollHandleIntoView(p.side)}else cursorTo(target)}
  function dragPreview(e){const p=previewPress;if(!p||p.id!==e.pointerId)return;const dx=e.clientX-p.x,dy=e.clientY-p.y;
    if(p.kind==='tap'&&Math.hypot(dx,dy)>9){stopHold();hideEditMenu();lastTap=null;p.kind=Math.abs(dy)>Math.abs(dx)*1.25&&preview.scrollHeight>preview.clientHeight?'scroll':p.hadSelection?'ignore':'cursor'}
    if(p.kind==='handle'||p.kind==='cursor'){if(!p.started&&Math.abs(dx)>=9){p.started=true;lastTap=null}if(p.started)relativeDrag(p,e.clientX)}
    else if(p.kind==='scroll')preview.scrollTop=p.scroll-dy;
    if(e.cancelable)e.preventDefault()
  }
  preview.addEventListener('pointermove',dragPreview);
  function cancelPreview(e){if(previewPress?.id===e.pointerId){stopHold();const p=previewPress;previewPress=null;lastTap=null;if(p.kind==='handle'&&selection)showEditMenu()}}
  preview.addEventListener('pointercancel',cancelPreview);preview.addEventListener('lostpointercapture',cancelPreview);
  preview.addEventListener('pointerup',e=>{const p=previewPress;if(!p||p.id!==e.pointerId)return;dragPreview(e);stopHold();previewPress=null;e.preventDefault();if(p.kind==='handle'){if(selection)showEditMenu();return}if(p.kind!=='tap')return;const now=performance.now(),q=previewPosition(e.clientX,e.clientY);if(lastTap&&now-lastTap.time<=360&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<=24){lastTap=null;if(p.hitText){const word=wordAt(q);if(word)setSelection(word.start,word.end);else showEditMenu()}else{cursorTo(q);showEditMenu()}}else{lastTap={time:now,x:e.clientX,y:e.clientY};cursorTo(q)}});
  preview.addEventListener('contextmenu',e=>e.preventDefault());preview.addEventListener('scroll',()=>{if(menuVisible)placeEditMenu()},{passive:true});
  const actions=el('div','nf-actions'),modes=el('div','nf-modes'),candidates=el('div','nf-candidates'),grid=el('div','nf-grid');
  const modeButtons=[];
  function refresh(){paintPreview();if(menuVisible)placeEditMenu();modeButtons.forEach(b=>{b.classList.toggle('nf-active',b.dataset.mode===mode);b.setAttribute('aria-pressed',String(b.dataset.mode===mode))});renderCandidates();syncKeys()}
  function remember(){history.push({value,pos,readingStart,readingEnd,selection:selection?{...selection}:null});if(history.length>100)history.shift()}
  function undo(){const previous=history.pop();if(!previous)return;clipboardEpoch++;hideEditMenu();({value,pos,readingStart,readingEnd,selection}=previous);candidateIndex=-1;lastTap=null;refresh()}
  function replace(a,b,str,nextReadingStart=readingStart,nextReadingEnd=readingEnd+str.length-(b-a),nextPos=a+str.length){const next=value.slice(0,a)+str+value.slice(b);if(next.length>max)return false;clipboardEpoch++;hideEditMenu();if(next!==value||selection||readingStart!==nextReadingStart||readingEnd!==nextReadingEnd)remember();value=next;selection=null;pos=Math.max(0,Math.min(next.length,nextPos));readingStart=Math.max(0,Math.min(pos,nextReadingStart));readingEnd=Math.max(pos,Math.min(next.length,nextReadingEnd));lastTap=null;refresh();return true}
  function insert(c){if(!c)return;candidateIndex=-1;const a=selection?.start??pos,b=selection?.end??pos;const composing=mode==='kana'||mode==='kata'?/^[ぁ-ゖァ-ヶー]+$/.test(c):!/\s/.test(c);const p=a+c.length;replace(a,b,c,composing?(selection?a:readingStart):p,composing?(selection?p:readingEnd+c.length):p)}
  function remove(){candidateIndex=-1;if(selection){const {start,end}=selection;replace(start,end,'',start,start);return}if(pos===0)return;const a=neighbor(pos,-1),n=pos-a;replace(a,pos,'',Math.min(readingStart,a),readingEnd-n)}
  function move(dir){lastTap=null;if(selection){cursorTo(dir<0?selection.start:selection.end);return}cursorTo(neighbor(pos,dir))}
  function alter(){const ch=Array.from(value.slice(0,pos)).at(-1);if(!selection&&pos>readingStart&&ch&&variant(ch)!==ch){candidateIndex=-1;replace(pos-ch.length,pos,variant(ch))}else showSymbols('saved')}
  function segment(){return value.slice(readingStart,pos)}
  let conversionMemo={key:'',list:[]};
  function options(){const raw=segment();if(!raw)return [];if(mode==='kana'||mode==='kata'){const key=mode+'\u0000'+raw+'\u0000'+(dictionaryHost().NoggyMozc?.length||0);if(conversionMemo.key!==key)conversionMemo={key,list:[raw,...convert(raw)]};return rankCandidates(mode,raw,conversionMemo.list)}const full=raw.replace(/[!-~]/g,x=>String.fromCharCode(x.charCodeAt(0)+0xfee0));const list=[raw,full];if(mode==='number'&&/^\d{4,}$/.test(raw))list.push(raw.replace(/\B(?=(\d{3})+(?!\d))/g,','));return rankCandidates(mode,raw,list)}
  const expand=btn('⌄',()=>{expanded=!expanded;renderCandidates()},'nf-expand');
  const candidateRow=el('div','nf-candidate-row');candidateRow.append(candidates,expand);
  let shownCandidateReading='',shownCandidateExpanded=false;
  function renderCandidates(){const list=options(),key=mode+'\u0000'+segment(),same=key===shownCandidateReading&&expanded===shownCandidateExpanded;const left=same?candidates.scrollLeft:0,top=same?candidates.scrollTop:0;shownCandidateReading=key;shownCandidateExpanded=expanded;candidates.replaceChildren();if(candidateIndex>=list.length)candidateIndex=-1;candidates.classList.toggle('nf-expanded',expanded);expand.textContent=expanded?'⌃':'⌄';expand.setAttribute('aria-expanded',String(expanded));expand.setAttribute('aria-label',expanded?'変換候補を折りたたむ':'変換候補をすべて表示');expand.hidden=!list.length;const fragment=document.createDocumentFragment();list.forEach((c,i)=>{const b=btn(c,()=>commitCandidate(c));b.classList.toggle('nf-active',i===candidateIndex);b.setAttribute('aria-pressed',String(i===candidateIndex));fragment.append(b)});candidates.append(fragment);candidates.scrollLeft=left;candidates.scrollTop=top}
  function commitCandidate(c,learn=true){const raw=segment(),start=readingStart,end=pos,nextStart=start+c.length,nextEnd=readingEnd+c.length-(end-start);candidateIndex=-1;expanded=false;if(replace(start,end,c,nextStart,nextEnd,nextEnd)&&learn){learnCandidate(mode,raw,c);renderCandidates()}}
  function convertOrSpace(){const list=options();if(list.length){candidateIndex=candidateIndex<0?(list[0]===segment()&&list.length>1?1:0):(candidateIndex+1)%list.length;renderCandidates();revealCandidate(candidates,candidates.children[candidateIndex])}else insert(' ')}
  function confirmOrReturn(){if(!selection&&pos===readingStart&&readingEnd>pos){cursorTo(readingEnd);return}const raw=segment();if(raw){const list=options();commitCandidate(list[candidateIndex]??raw,candidateIndex>=0);return}if(multiline)insert('\n');else finish('commit')}
  function changeMode(id){if(segment())commitCandidate(options()[candidateIndex]??segment(),candidateIndex>=0);mode=id;readingStart=readingEnd=pos;candidateIndex=-1;lastTap=null;expanded=false;symbolPanel.hidden=true;renderKeys();refresh()}
  const symbolPanel=el('div','nf-symbol-panel');symbolPanel.hidden=true;

  function saved(){try{const x=JSON.parse(localStorage.getItem(savedKey)||'[]');return Array.isArray(x)?x.filter(v=>typeof v==='string'):[]}catch{return []}}
  function showSymbols(which,force=false){if(!force&&!symbolPanel.hidden&&symbolPanel.dataset.kind===which){symbolPanel.hidden=true;return}symbolPanel.dataset.kind=which;symbolPanel.replaceChildren();const items=which==='saved'?saved():[];symbolPanel.hidden=!items.length;for(const v of items)symbolPanel.append(btn(v,()=>{insert(v);symbolPanel.hidden=true}))}
  function currentVariants(){const ch=Array.from(value.slice(0,pos)).at(-1)||'',h=hira(ch),group=variants.find(g=>g.includes(h));if(selection||pos<=readingStart||!group)return ['☻','','','',''];const adapt=x=>x?(h===ch?x:kata(x)):'';return ['゛゜小',adapt(Array.from(group).find(x=>'がぎぐげござじずぜぞだぢづでどばびぶべぼゔ'.includes(x))),adapt(Array.from(group).find(x=>'ぱぴぷぺぽ'.includes(x))),adapt(Array.from(group).find(x=>'ぁぃぅぇぉっゃゅょゎ'.includes(x))),adapt(group[0])]}
  function syncKeys(){if(variantKey){const chars=currentVariants();variantKey.querySelector('.nf-center').textContent=chars[0];variantKey.setAttribute('aria-label',chars[0]==='☻'?'登録文字':'濁点・半濁点・小文字')}if(spaceKey)spaceKey.textContent=segment()?'次候補':'空白';if(returnKey)returnKey.textContent=readingEnd>readingStart?'確定':multiline?'改行':'完了'}
  function flick(chars,label=chars[0],hint='',extra='',handler=null){
    const b=btn(' ',()=>{},'nf-key '+extra);b.replaceChildren();b.setAttribute('aria-label',label+'：'+chars.filter(Boolean).join(' '));const middle=el('span','nf-center',label);b.append(middle);if(hint)middle.append(el('small','nf-hint',hint));
    let overlay=null,shown=-1;function clear(){overlay?.remove();overlay=null;shown=-1;b.classList.remove('nf-active')}
    // Show only the current directional character, never the other choices.
    function select(i){if(i===shown)return;shown=i;overlay?.remove();overlay=null;const ch=press?.chars[i];if(i===0||!ch)return;overlay=el('span','nf-flick-overlay');const n=el('span','nf-flick-cell',ch);n.dataset.dir=String(i);overlay.append(n);b.append(overlay)}
    function getChars(){return typeof handler?.chars==='function'?handler.chars():chars}
    function apply(ch){if(!ch)return;if(handler?.apply)handler.apply(ch);else insert(ch)}
    b.onpointerdown=e=>{if(e.button!==0||press)return;e.preventDefault();const activeChars=getChars();press={id:e.pointerId,b,x:e.clientX,y:e.clientY,index:0,chars:activeChars};b.classList.add('nf-active');select(0);try{b.setPointerCapture(e.pointerId)}catch{}};
    b.onpointermove=e=>{if(press?.id!==e.pointerId||press.b!==b)return;press.index=flickIndex(e.clientX-press.x,e.clientY-press.y);select(press.index)};
    b.onpointerup=e=>{if(press?.id!==e.pointerId||press.b!==b)return;e.preventDefault();const i=flickIndex(e.clientX-press.x,e.clientY-press.y),ch=press.chars[i];press=null;clear();apply(ch)};
    b.onpointercancel=b.onlostpointercapture=()=>{if(press?.b===b){press=null;clear()}};
    b.onclick=e=>{if(e.detail===0&&!e.pointerType)apply(getChars()[0])};return b
  }
  // Visual feedback only: do not change the existing click/focus behavior.
  function toolFeedback(b){let id=null;const clear=()=>{id=null;b.classList.remove('nf-pressed')};const end=e=>{if(e.pointerId===id)clear()};
    b.addEventListener('pointerdown',e=>{if(e.button!==0||id!==null)return;id=e.pointerId;b.classList.add('nf-pressed')});
    for(const type of ['pointerup','pointercancel','pointerleave','lostpointercapture'])b.addEventListener(type,end);
    b.addEventListener('blur',clear);return b
  }
  let stopDeleteHold=()=>{};
  function backspaceKey(){
    const b=btn('',()=>{},'nf-key nf-tool nf-side nf-backspace');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 32 24');svg.setAttribute('aria-hidden','true');
    for(const [cls,d] of [['nf-delete-outline','M11 3 H27 Q29 3 29 5 V19 Q29 21 27 21 H11 L2 12 Z'],['nf-delete-cross','M15 8 L23 16 M23 8 L15 16']]){const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('class',cls);p.setAttribute('d',d);svg.append(p)}b.append(svg);
    b.setAttribute('aria-label','1文字削除・長押しで連続削除');
    let active=null,timer=null,repeatCount=0,lastPointer=-Infinity;
    function stop(){if(timer!==null){clearTimeout(timer);timer=null}if(active===null)return;const id=active;active=null;b.classList.remove('nf-active');window.removeEventListener('pointerup',end,true);window.removeEventListener('pointercancel',end,true);window.removeEventListener('blur',stop);document.removeEventListener('visibilitychange',visibility);try{if(b.hasPointerCapture(id))b.releasePointerCapture(id)}catch{}}
    function end(e){if(e.pointerId===active)stop()}
    function visibility(){if(document.hidden)stop()}
    function repeat(){timer=null;if(active===null||done||!b.isConnected){stop();return}if(pos===0)return;remove();repeatCount++;if(pos>0)timer=setTimeout(repeat,repeatCount>=12?45:85)}
    b.onpointerdown=e=>{if(e.button!==0||active!==null||done||press)return;e.preventDefault();lastPointer=performance.now();active=e.pointerId;repeatCount=0;b.classList.add('nf-active');try{b.setPointerCapture(e.pointerId)}catch{}window.addEventListener('pointerup',end,true);window.addEventListener('pointercancel',end,true);window.addEventListener('blur',stop);document.addEventListener('visibilitychange',visibility);remove();if(pos>0)timer=setTimeout(repeat,400)};
    b.onpointerup=end;b.onpointercancel=end;b.onlostpointercapture=end;
    b.oncontextmenu=e=>e.preventDefault();
    b.onclick=e=>{if(e.detail===0&&!e.pointerType&&performance.now()-lastPointer>800&&!done)remove()};
    stopDeleteHold=stop;return toolFeedback(b);
  }
  let stopCaseHold=()=>{};
  function setLatinCase(next){
    upper=next;lastLatinUpper=next;writeLocal(latinCaseKey,next);
  }
  function tapLatinCase(){
    if(capsLock){capsLock=false;setLatinCase(false);renderKeys();refresh();return}
    const ch=value.slice(pos-1,pos);
    if(!selection&&pos>readingStart&&/^[A-Za-z]$/.test(ch)){
      candidateIndex=-1;
      replace(pos-1,pos,ch===ch.toLowerCase()?ch.toUpperCase():ch.toLowerCase());
      return;
    }
    setLatinCase(!upper);renderKeys();refresh();
  }
  function latinCaseButton(){
    const b=btn('a/A',()=>{},'nf-key nf-tool nf-side nf-case'+(capsLock?' nf-caps-locked':''));
    b.setAttribute('aria-label',capsLock?'Caps Lock解除':'大文字・小文字切り替え（長押しでCaps Lock）');
    b.setAttribute('aria-pressed',String(capsLock));
    let active=null,timer=null,startX=0,startY=0,lastPointer=-Infinity;
    function stop(){
      if(timer!==null){clearTimeout(timer);timer=null}
      const id=active;active=null;b.classList.remove('nf-pressed');
      if(id!==null){try{if(b.hasPointerCapture(id))b.releasePointerCapture(id)}catch{}}
    }
    b.onpointerdown=e=>{
      if(e.button!==0||e.isPrimary===false||active!==null||press||done)return;
      e.preventDefault();active=e.pointerId;startX=e.clientX;startY=e.clientY;lastPointer=performance.now();
      b.classList.add('nf-pressed');try{b.setPointerCapture(active)}catch{}
      timer=setTimeout(()=>{
        if(active===null||done||!b.isConnected||mode!=='latin'){stop();return}
        capsLock=true;upper=true;stop();renderKeys();refresh();
      },500);
    };
    b.onpointermove=e=>{if(e.pointerId===active&&Math.hypot(e.clientX-startX,e.clientY-startY)>20)stop()};
    b.onpointerup=e=>{if(e.pointerId!==active)return;e.preventDefault();stop();tapLatinCase()};
    b.onpointercancel=b.onlostpointercapture=e=>{if(e.pointerId===active)stop()};
    b.oncontextmenu=e=>e.preventDefault();
    b.onclick=e=>{if(e.detail===0&&!e.pointerType&&performance.now()-lastPointer>800&&!done)tapLatinCase()};
    stopCaseHold=stop;return b;
  }
  function renderKeys(){stopDeleteHold();stopCaseHold();grid.replaceChildren();variantKey=null;const data=mode==='kana'?kana:mode==='kata'?kana.map(row=>row.map(kata)):mode==='latin'?(upper?latin:latin.map(row=>row.map(c=>c.toLowerCase()))):numbers;
    const keys=data.map(row=>mode==='latin'?flick(row,row.filter(Boolean).join(''),'','nf-latin'):mode==='number'?flick(row,row[0],row.slice(1).filter(Boolean).join(' '),'nf-number'):flick(row,row[0]+(row[0]==='わ'?'̲':'')));
    const tool=(txt,fn,cls='')=>toolFeedback(btn(txt,fn,'nf-key nf-tool '+cls));
    const side=(label,fn,active=false)=>tool(label,fn,'nf-side'+(active?' nf-mode-current':''));
    returnKey=tool(multiline?'改行':'完了',confirmOrReturn,'nf-return');
    spaceKey=side('空白',convertOrSpace);
    let lowerLeft,lowerMiddle;
    if(mode==='number'){lowerLeft=flick(brackets,'()[]','','nf-latin');lowerMiddle=keys[9]}
    else if(mode==='latin'){lowerLeft=latinCaseButton();lowerMiddle=keys[9]}
    else{
      variantKey=flick(['☻'],'☻','','nf-side',{chars:currentVariants,apply:ch=>{if(ch==='☻')showSymbols('saved');else if(ch==='゛゜小')alter();else{const prev=Array.from(value.slice(0,pos)).at(-1);if(prev){candidateIndex=-1;replace(pos-prev.length,pos,ch)}}}});lowerLeft=variantKey;lowerMiddle=keys[9]
    }
    const closeKey=tool('×',()=>finish('commit'),'nf-close');closeKey.setAttribute('aria-label','入力内容を保持してキーボードを閉じる');
    grid.append(side('☆123',()=>changeMode('number'),mode==='number'),keys[0],keys[1],keys[2],backspaceKey(),side('ABC',()=>changeMode('latin'),mode==='latin'),keys[3],keys[4],keys[5],spaceKey,side('あいう',()=>changeMode('kana'),mode==='kana'||mode==='kata'),keys[6],keys[7],keys[8],returnKey,closeKey,lowerLeft,lowerMiddle,keys[10]);syncKeys()
  }
  let unlockPage=()=>{};
  let viewportW=window.innerWidth,viewportH=window.innerHeight;
  function resetKeyboardGestures(){
    if(press){const p=press;p.b.onpointercancel?.({pointerId:p.id});try{if(p.b.hasPointerCapture(p.id))p.b.releasePointerCapture(p.id)}catch{}}
    if(previewPress){const p=previewPress;cancelPreview({pointerId:p.id});try{if(preview.hasPointerCapture(p.id))preview.releasePointerCapture(p.id)}catch{}}
    stopHold();stopDeleteHold();stopCaseHold();lastTap=null;
    dialog.querySelectorAll('.nf-pressed,.nf-active').forEach(b=>b.classList.remove('nf-pressed','nf-active'));
  }
  function keyboardViewportChanged(){const w=window.innerWidth,h=window.innerHeight;if(w===viewportW&&h===viewportH)return;viewportW=w;viewportH=h;resetKeyboardGestures();if(menuVisible)placeEditMenu()}
  function removeViewportListeners(){window.removeEventListener('resize',keyboardViewportChanged);window.visualViewport?.removeEventListener('resize',keyboardViewportChanged);window.removeEventListener('blur',resetKeyboardGestures)}
  function finish(action){if(done)return;done=true;removeViewportListeners();try{resetKeyboardGestures();stopHold();clearTimeout(statusTimer);hideEditMenu();stopDeleteHold();stopCaseHold()}finally{try{if(dialog.open)dialog.close()}catch{}finally{try{dialog.remove()}finally{unlockPage();if(session?.dialog===dialog)session=null}}}
    if(!target.isConnected)return;
    if(action==='commit'){target.value=value;target.dispatchEvent(new Event('input',{bubbles:true}));target.dispatchEvent(new Event('change',{bubbles:true}));target.dispatchEvent(new Event('noggy-text-commit',{bubbles:true}))}
    else target.dispatchEvent(new Event('noggy-text-cancel',{bubbles:true}));
  }
  const bottom=el('div','nf-bottomline');bottom.append(btn('全消去',()=>{remember();clipboardEpoch++;hideEditMenu();value='';selection=null;pos=readingStart=readingEnd=0;candidateIndex=-1;lastTap=null;refresh()}));
  const inputArea=el('div','nf-input-area');inputArea.append(preview,editMenu,clipboardStatus);const keyArea=el('div','nf-key-area');keyArea.append(candidateRow,grid,symbolPanel,bottom);const body=el('div','nf-body');body.append(inputArea,keyArea);dialog.append(head,body);dialog.addEventListener('cancel',e=>{e.preventDefault();finish('cancel')});dialog.addEventListener('close',()=>{if(!done)finish('cancel')});
  // Keep the actual field unfocused; the fixed custom panel is independent of iPadOS.
  target.readOnly=true;target.inputMode='none';target.dataset.noggyIdle='1';delete target.dataset.noggyNative;document.body.append(dialog);session={target,dialog,finish};try{unlockPage=lockKeyboardPage(dialog);if(document.activeElement===target)target.blur();renderKeys();dialog.showModal();window.addEventListener('resize',keyboardViewportChanged);window.visualViewport?.addEventListener('resize',keyboardViewportChanged);window.addEventListener('blur',resetKeyboardGestures);refresh();loadMozc().then(()=>{if(!done&&session?.dialog===dialog&&candidateIndex<0){conversionMemo.key='';renderCandidates()}}).catch(()=>{});return true}catch(e){finish('cancel');throw e}
}

let settingsDialog=null;
function settingsLayoutCSS(d){const style=document.createElement('style');style.textContent="\n.nf-dialog.nf-settings .nf-settings-row{display:grid;grid-template-columns:minmax(110px,1fr) minmax(0,1.3fr);gap:8px;align-items:center;min-width:0;margin:8px 0}.nf-dialog.nf-settings .nf-settings-row>label{min-width:0;white-space:nowrap;font-size:13px;line-height:1.35}.nf-dialog.nf-settings .nf-settings-row.nf-settings-range{grid-template-columns:minmax(105px,1fr) minmax(50px,1fr) 49px;gap:7px}.nf-dialog.nf-settings .nf-settings-row.nf-settings-range>span{text-align:right;white-space:nowrap;font-size:12px;font-variant-numeric:tabular-nums}.nf-dialog.nf-settings .nf-settings-row select,.nf-dialog.nf-settings .nf-settings-row input[type=range]{width:100%;min-width:0;max-width:100%;margin:0}.nf-dialog.nf-settings .nf-settings-row select{min-height:34px;font-size:13px}.nf-dialog.nf-settings .nf-settings-row.nf-settings-color{grid-template-columns:minmax(100px,1fr) 48px minmax(78px,100px)}.nf-dialog.nf-settings .nf-settings-color input[type=color]{width:48px;min-width:0}.nf-dialog.nf-settings .nf-settings-color .nf-color-hex{width:100%;min-width:0;font-family:monospace;font-size:13px;text-align:center;white-space:nowrap}.nf-dialog.nf-settings label.nf-settings-row{display:flex;align-items:center;gap:8px}.nf-dialog.nf-settings .nf-settings-row[hidden]{display:none!important}.nf-dialog.nf-settings button{white-space:nowrap;line-height:1.3;font-size:13px}.nf-dialog.nf-settings .nf-setting-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}.nf-dialog.nf-settings .nf-setting-tabs button{min-width:0;padding:7px 4px}.nf-dialog.nf-settings .nf-dict-row button,.nf-dialog.nf-settings .nf-dict-input button{flex:0 0 auto;min-width:44px;min-height:34px;padding:5px 7px}.nf-dialog.nf-settings .nf-dict-row span{overflow-wrap:anywhere;word-break:normal}.nf-dialog.nf-settings .nf-settings-footer{flex-wrap:wrap;gap:6px}.nf-dialog.nf-settings .nf-head h2{font-size:18px;line-height:1.25;margin:0}.nf-dialog.nf-settings .nf-head>button{flex:none}.nf-dialog.nf-settings .nf-key-area .nf-mini-grid{min-width:0}.nf-dialog.nf-settings .nf-mini-grid .nf-key{font-size:clamp(13px,4vw,23px)}\n@media(max-width:350px){.nf-dialog.nf-settings .nf-settings-row{grid-template-columns:minmax(90px,1fr) minmax(0,1.3fr)}.nf-dialog.nf-settings .nf-settings-row.nf-settings-range{grid-template-columns:minmax(90px,1fr) minmax(40px,1fr) 43px}.nf-dialog.nf-settings .nf-settings-row>label{font-size:12px}.nf-dialog.nf-settings button{font-size:12px}}";d.append(style)}
function openSettings(){if(settingsDialog?.open)return;if(session)return;css();const d=el('dialog','nf-dialog nf-settings');settingsDialog=d;d.setAttribute('aria-label','キーボード設定');let draft={...keyboardSettings};const button=(label,fn,cls='')=>{const b=el('button',cls,label);b.type='button';b.onclick=fn;return b};const heading=el('div','nf-head');heading.append(el('h2','','キーボード設定'),button('閉じる',()=>d.close()));const tabs=el('div','nf-setting-tabs'),appearance=el('section'),dictionaryPanel=el('section'),learning=el('section'),status=el('p','nf-status');status.setAttribute('role','status');function msg(s){status.textContent=s}const tabButtons=[];for(const [title,panel] of [['外観',appearance],['辞書登録',dictionaryPanel],['変換学習',learning]]){const b=button(title,()=>{for(const [t,p] of tabButtons){p.hidden=p!==panel;t.setAttribute('aria-pressed',String(p===panel))}msg('')});tabButtons.push([b,panel]);tabs.append(b)}tabButtons[0][0].setAttribute('aria-pressed','true');dictionaryPanel.hidden=learning.hidden=true;
const preview=el('div','nf-key-area');const mini=el('div','nf-grid nf-mini-grid');for(const label of ['☆123','あ','か','さ','空白']){const b=button(label,()=>{},'nf-key'+(label==='空白'||label==='☆123'?' nf-tool nf-side':''));if(label==='空白')b.classList.add('nf-pressed');if(label==='☆123')b.classList.add('nf-mode-current');mini.append(b)}preview.append(el('p','','変換候補　撮影　カメラ　現場'),mini);appearance.append(el('h3','','テーマ'),preview);
const controls={};function row(label,input){const w=el('div','nf-settings-row'+(input.tagName==='SELECT'?' nf-settings-select':input.type==='range'?' nf-settings-range':' nf-settings-color')),l=el('label','',label);l.htmlFor=input.id='nf-settings-'+Object.keys(controls).length;w.append(l,input);appearance.append(w);return w}
const theme=el('select');for(const [value,label] of [['dark','ダーク'],['light','ライト'],['system','端末設定に連動'],['custom','カスタム']]){const o=el('option','',label);o.value=value;theme.append(o)}controls.theme=theme;row('表示モード',theme);
const customRows=[];for(const [key,label] of [['background','背景色'],['key','キーの色'],['pressed','押下時の色'],['current','選択中の色']]){const input=el('input');input.type='color';controls[key]=input;const w=row(label,input);const hex=el('input','nf-color-hex');hex.type='text';hex.maxLength=7;hex.spellcheck=false;hex.setAttribute('aria-label',label+'（16進数）');hex.dataset.noggyJapanese='1';hex.value=draft[key];w.append(hex);input.nfHex=hex;customRows.push(w);input.oninput=()=>{draft[key]=input.value;update()};const applyHex=()=>{const value=hex.value.trim();if(/^#[0-9a-f]{6}$/i.test(value)){draft[key]=value;update()}else{hex.value=draft[key]}};hex.addEventListener('change',applyHex)}
for(const [key,label,min,max] of [['size','文字サイズ',85,125],['height','キーの高さ',85,125],['radius','角の丸み',5,18],['gap','キーの間隔',75,130]]){const input=el('input');input.type='range';input.min=min;input.max=max;controls[key]=input;const w=row(label,input),out=el('span');w.append(out);input.oninput=()=>{draft[key]=Number(input.value);update()};input.nfOutput=out}
function update(){theme.value=draft.theme;for(const [k,input] of Object.entries(controls)){input.value=draft[k];if(input.nfHex)input.nfHex.value=draft[k].toUpperCase();if(input.nfOutput)input.nfOutput.textContent=draft[k]+(k==='radius'?'px':'%')}customRows.forEach(x=>x.hidden=draft.theme!=='custom');applyKeyboardTheme(preview,draft)}
theme.onchange=()=>{draft.theme=theme.value;update()};appearance.append(button('外観を初期値に戻す',()=>{draft={...defaults,learn:draft.learn};update()}));
function prepareDictionaryField(input){input.dataset.noggyJapanese='1';input.dataset.noggyIdle='1';input.readOnly=true;input.inputMode='none';input.autocomplete='off'}
function editWithFlick(input){prepareDictionaryField(input);open(input)}
const readInput=el('input'),wordInput=el('input');for(const [input,label] of [[readInput,'読み（ひらがな）'],[wordInput,'登録する単語']]){input.type='text';input.maxLength=120;input.placeholder=label;input.setAttribute('aria-label',label);prepareDictionaryField(input);const line=el('div','nf-dict-input');line.append(input,button('フリック入力',()=>editWithFlick(input)));dictionaryPanel.append(line)}
const dictList=el('div','nf-dict-list'),shortcutList=el('div','nf-dict-list'),shortcut=el('input');shortcut.type='text';shortcut.maxLength=120;shortcut.placeholder='☻キーで呼び出す文字';shortcut.setAttribute('aria-label','登録文字');prepareDictionaryField(shortcut);
function saveRows(key,rows,success){if(writeLocal(key,rows)){msg(success);renderLists();return true}msg('端末への保存に失敗しました。');return false}
function renderLists(){dictList.replaceChildren();const rows=userWords();if(!rows.length)dictList.append(el('p','','登録単語はありません'));for(const [reading,word] of rows){const item=el('div','nf-dict-row');item.append(el('span','',reading+' → '+word),button('編集',()=>{readInput.value=reading;wordInput.value=word;editPair=[reading,word];editWithFlick(readInput)}),button('削除',()=>saveRows(userDictKey,userWords().filter(x=>x[0]!==reading||x[1]!==word),'単語を削除しました。')));dictList.append(item)}shortcutList.replaceChildren();const saved=readLocal(savedKey,[]);if(!Array.isArray(saved)||!saved.length)shortcutList.append(el('p','','登録文字はありません'));else for(const v of saved.filter(x=>typeof x==='string')){const item=el('div','nf-dict-row');item.append(el('span','',v),button('削除',()=>saveRows(savedKey,saved.filter(x=>x!==v),'登録文字を削除しました。')));shortcutList.append(item)}}
let editPair=null;dictionaryPanel.prepend(el('h3','','ユーザー辞書'),el('p','','読みを入力すると登録した単語が変換候補に表示されます。'));dictionaryPanel.append(button('単語を登録・更新',()=>{const reading=readingKey(readInput.value),word=wordInput.value.trim();if(!reading||!word){msg('読みと単語を入力してください。');return}if(!/^[ぁ-ゖー]+$/.test(reading)){msg('読みはひらがなで入力してください。');return}let rows=userWords();if(editPair)rows=rows.filter(x=>x[0]!==editPair[0]||x[1]!==editPair[1]);rows=rows.filter(x=>x[0]!==reading||x[1]!==word);if(rows.length>=1000){msg('登録上限は1,000件です。');return}if(saveRows(userDictKey,[[reading,word],...rows],'単語を登録しました。')){readInput.value=wordInput.value='';editPair=null}}),button('入力をクリア',()=>{readInput.value=wordInput.value='';editPair=null}),dictList,el('h3','','☻ 登録文字'),el('p','','読みを入力せず、☻キーから直接呼び出す文字を登録します。'));
const shortcutLine=el('div','nf-dict-input');shortcutLine.append(shortcut,button('フリック入力',()=>editWithFlick(shortcut)),button('登録',()=>{const v=shortcut.value.trim(),old=readLocal(savedKey,[]);if(v&&saveRows(savedKey,[...new Set([v,...(Array.isArray(old)?old:[])])].slice(0,100),'登録文字を保存しました。'))shortcut.value=''}));dictionaryPanel.append(shortcutLine,shortcutList);
const learnLabel=el('label','nf-settings-row'),learnToggle=el('input');learnToggle.type='checkbox';learnToggle.checked=draft.learn;learnToggle.onchange=()=>{draft.learn=learnToggle.checked};learnLabel.append(learnToggle,el('span','','最近確定した変換候補を先頭に表示'));learning.append(el('h3','','変換履歴の学習'),learnLabel,el('p','','同じ読みの変換候補を、直近に確定した順に並べます。履歴はこの端末・ブラウザに保存され、外部には送信されません。'));
const clear=button('変換履歴を消去',()=>{clear.hidden=true;confirmClear.hidden=false;cancelClear.hidden=false},'nf-danger'),confirmClear=button('履歴を消去する',()=>{if(writeLocal(learnKey,[]))msg('変換履歴を消去しました。');else msg('消去できませんでした。');clear.hidden=false;confirmClear.hidden=cancelClear.hidden=true},'nf-danger'),cancelClear=button('キャンセル',()=>{clear.hidden=false;confirmClear.hidden=cancelClear.hidden=true});confirmClear.hidden=cancelClear.hidden=true;learning.append(clear,confirmClear,cancelClear);
const footer=el('div','nf-settings-footer');footer.append(button('キャンセル',()=>d.close()),button('設定を保存',()=>{const next=cleanSettings(draft);if(!writeLocal(settingsKey,next)){msg('設定の保存に失敗しました。');return}keyboardSettings=next;d.close()},'nf-done'));d.append(heading,tabs,appearance,dictionaryPanel,learning,status,footer);settingsLayoutCSS(d);d.addEventListener('close',()=>{settingsDialog=null;d.remove()});document.body.append(d);renderLists();update();d.nfUpdate=update;d.showModal()}
function addSettingsHeader(){if(document.getElementById('openKeyboardSettings'))return;const main=document.querySelector('.app-header .project-header-actions'),factor=window.parent===window?document.querySelector('.factor-heading'):null;const host=(main&&document.getElementById('workspaceMenu'))||main||factor;if(!host)return;css();const b=el('button');b.type='button';b.id='openKeyboardSettings';b.setAttribute('aria-label','キーボード設定');b.title='キーボード設定';const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d','M3 6h18v12H3z M6 9h1m3 0h1m3 0h1m3 0h1M6 12h1m3 0h1m3 0h1m3 0h1M8 15h8');svg.append(p);b.append(svg,el('span','',main?'キーボード設定':'キーボード'));b.onclick=openSettings;const before=main?(host.id==='workspaceMenu'?document.getElementById('openCleaner'):document.getElementById('openManual')):document.getElementById('jumpResult');host.insertBefore(b,before?.parentNode===host?before:null)}

window.NoggyFlick={open,openSettings,isOpen:()=>!!session,close:()=>session?.finish('cancel')};
window.addEventListener('pagehide',()=>session?.finish('cancel'));window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change',()=>{if(session)applyKeyboardTheme(session.dialog);if(settingsDialog?.open)settingsDialog.nfUpdate?.()});window.addEventListener('storage',e=>{if(e.key===settingsKey){keyboardSettings=cleanSettings(readLocal(settingsKey,defaults));if(session)applyKeyboardTheme(session.dialog)}});addSettingsHeader();
})();