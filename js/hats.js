/* 帽子库元数据
 * 素材来源：taurusxin/ChristmasHat（MIT License），已剔除其中 1 张眼罩图，共 34 款。
 * auto 字段用于「自动识别人脸戴帽」：
 *   wf  : 帽子宽度 / 两眼间距
 *   gap : 帽檐锚点相对眉心沿头顶方向的偏移 / 两眼间距
 *   ay  : 帽檐锚点在帽子图片中的纵向位置（0 顶部 ~ 1 底部）
 *   rot : 帽子素材自身倾斜角偏移（度）
 */
(function () {
  const CATEGORIES = [
    { id: 'all', name: '全部' },
    { id: 'classic', name: '经典' },
    { id: 'cartoon', name: '手绘' },
    { id: 'antler', name: '鹿角' },
    { id: 'cozy', name: '精灵针织' },
    { id: 'custom', name: '我的' },
  ];

  const list = [];
  const classicFiles = ['2', '3', '4', '5', '6', '7', '8', '9', '11', '12', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29'];
  classicFiles.forEach((num, i) => {
    list.push({
      id: 'h' + num,
      file: num + '.png',
      name: '经典圣诞帽 ' + String(i + 1).padStart(2, '0'),
      cat: 'classic',
      auto: { wf: 3.3, gap: 0.66, ay: 0.9, rot: 0 },
    });
  });

  list.push(
    { id: 'hc1', file: '1.png', name: '手绘金铃圣诞帽', cat: 'cartoon', auto: { wf: 3.4, gap: 0.62, ay: 0.92, rot: 0 } },
    { id: 'hc10', file: '10.png', name: '手绘侧戴圣诞帽', cat: 'cartoon', auto: { wf: 3.5, gap: 0.62, ay: 0.9, rot: 0 } },
    { id: 'hc13', file: '13.png', name: '手绘红鹿角', cat: 'cartoon', auto: { wf: 3.1, gap: 0.4, ay: 0.96, rot: 0 } },
    { id: 'h14', file: '14.png', name: '红色鹿角头饰', cat: 'antler', auto: { wf: 3.1, gap: 0.4, ay: 0.96, rot: 0 } },
    { id: 'hAntlers', file: 'santa-hat-antlers.png', name: '驯鹿角发箍', cat: 'antler', auto: { wf: 3.1, gap: 0.4, ay: 0.96, rot: 0 } },
    { id: 'hBeanie', file: 'santa-hat-beanie.png', name: '针织毛球帽', cat: 'cozy', auto: { wf: 3.2, gap: 0.72, ay: 0.9, rot: 0 } },
    { id: 'hElf', file: 'santa-hat-elf.png', name: '绿色精灵帽', cat: 'cozy', auto: { wf: 3.3, gap: 0.62, ay: 0.9, rot: 0 } },
    { id: 'hStar', file: 'santa-hat-star.png', name: '星星精灵帽', cat: 'cozy', auto: { wf: 3.3, gap: 0.62, ay: 0.9, rot: 0 } },
    { id: 'hTartan', file: 'santa-hat-tartan.png', name: '格纹圣诞帽', cat: 'cozy', auto: { wf: 3.3, gap: 0.66, ay: 0.9, rot: 0 } }
  );

  window.HAT_CATEGORIES = CATEGORIES;
  window.HAT_LIST = list;
})();
