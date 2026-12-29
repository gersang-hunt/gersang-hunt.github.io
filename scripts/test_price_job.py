import copy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import urllib.error

import price_job as job
import fetch_prices as api


class PriceTests(unittest.TestCase):
    def setUp(self):
        api._stopped.clear()
        self.addCleanup(api._stopped.clear)
        self.old=job.load(job.DATA)
        work=tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        for name in ['DATA','STATE']:
            p=patch.object(job,name,Path(work.name)/name)
            p.start()
            self.addCleanup(p.stop)
        api.write_json(str(job.DATA),self.old)

    def test_every_item(self):
        new=copy.deepcopy(self.old)
        new.pop('aliases',None)
        new['items']={k:[None,0,None] for k in list(self.old['items'])[::2]}
        result=job.protect(self.old,new)
        self.assertEqual(result['items'],self.old['items'])
        self.assertEqual(result['aliases'],self.old['aliases'])
        self.assertEqual(len(result['retained']),sum(bool(r[2]) for r in self.old['items'].values()))
        result['server']={'id':1}
        with self.assertRaises(ValueError):
            job.protect(self.old,result)

    def test_access(self):
        for code in (403,429):
            api._stopped.clear()
            error=urllib.error.HTTPError('test',code,'denied',{},None)
            with patch.object(api.urllib.request,'urlopen',side_effect=error) as opener:
                self.assertEqual(job.run('main'),1)
                self.assertEqual(job.load(job.STATE)['main']['state'],'http'+str(code))
                with self.assertRaises(api.AccessStopped):
                    api.fetch_market_listings('item','itemName',print)
                with self.assertRaises(api.AccessStopped):
                    api.verify_market_prices(['a','b'],print,1,0)
                self.assertEqual(opener.call_count,1)
                self.assertEqual(job.load(job.DATA),self.old)

    def test_modes(self):
        # Replay the installed price table without opening a network connection.
        records = [(n, r) for n, r in self.old['items'].items() if r[2]]
        def market(category, field, log, workers, spacing):
            self.assertEqual((workers, spacing), (2, .4))
            rows = records[1::2] if category == 'unit' else records[::2]
            prices = {api.norm(n): r[2] for n, r in rows}
            names = {api.norm(n): n for n, _ in rows}
            return prices, names, dict(snapshotAt='2099-01-01T01:00:00',
                stalePages=0, totalElements=len(rows), rows=len(rows))
        groups = [dict(id=i, name=str(i)) for i in range(781)]
        group = dict(dropItemList=[dict(itemName='테스트 편성 전용', itemSellPrice=50)])
        for mode in ('regular', 'full'):
            with patch.object(api, 'load_catalog', return_value=groups) as catalog, \
                 patch.object(api, 'load_items', return_value={}), \
                 patch.object(api, 'pace'), patch.object(api, 'fetch_group', return_value=group) as fetch, \
                 patch.object(api, 'fetch_market_listings', side_effect=market), \
                 patch.object(api.urllib.request, 'urlopen', side_effect=AssertionError):
                job.update(self.old, 0, mode)
            result = job.load(job.DATA)
            self.assertEqual(catalog.call_count, int(mode == 'full'))
            self.assertEqual(fetch.call_count, 781 if mode == 'full' else 0)
            self.assertEqual('테스트 편성 전용' in result['items'], mode == 'full')
            for name, row in self.old['items'].items():
                self.assertEqual(result['items'][name], row, name)
            for alias, target in self.old['aliases'].items():
                self.assertEqual(result['aliases'][alias], target)

    def test_bad_snapshots(self):
        before = job.DATA.read_bytes()
        for case in ('partial', 'mixed', 'old', 'missing', 'groups', 'empty'):
            data = copy.deepcopy(self.old)
            data['updatedAt'] = '2099-01-01T00:00:00Z'
            info = data['market']['items']
            if case == 'partial':
                info['rows'] -= 1
            if case == 'mixed':
                info['stalePages'] = 1
            if case == 'old':
                info['snapshotAt'] = '2000-01-01T00:00:00'
            if case == 'missing':
                info.pop('snapshotAt')
            if case == 'groups':
                data['groups'] = dict(total=781, refreshed=600)
            if case == 'empty':
                for row in data['items'].values():
                    row[2] = None
            def mock(argv):
                api.write_json(argv[argv.index('--out')+1], data)
                return 0
            with patch.object(api,'main',mock), self.assertRaises(ValueError, msg=case):
                job.update(self.old, 0, 'full' if case == 'groups' else 'regular')
            self.assertEqual(job.DATA.read_bytes(), before)

    def test_rollover(self):
        def page(sec, price):
            return dict(totalPages=2, totalElements=2, contents=[
                dict(itemName='표본', price=price, createdAt='2026-12-29T10:20:'+sec)])
        a,b,c = page('01',1),page('02',5),page('02',7)
        self.assertIsNone(api.page_signature(a['contents']+b['contents']))
        with patch.object(api, 'yukeuijeon_page', side_effect=[a,a,b,c,b]):
            prices, _, stats = api.fetch_market_listings('item','itemName',print,1,0)
        self.assertEqual(prices, {'표본':5})
        self.assertEqual(stats['stalePages'], 0)
        self.assertEqual(stats['rows'],2)

    def test_phases(self):
        def mock(argv):
            data=copy.deepcopy(self.old)
            data['updatedAt']='2099-01-01T00:00:00Z'
            api.write_json(argv[argv.index('--out')+1],data)
            return 0
        with patch.object(api,'main',mock):
            self.assertEqual(job.run('main'),0)
        primary=job.DATA.read_bytes()
        self.assertEqual(job.run('extra',timed_out=True),1)
        self.assertEqual(primary, job.DATA.read_bytes())
        self.assertEqual(job.load(job.STATE)['main']['state'],'ok')
        checked=[]
        def verify(batch,*args):
            checked.append(set(batch))
            return {},{},dict(checked=len(batch),found=0,failed=0)
        with patch.object(api,'verify_market_prices',verify):
            self.assertEqual(job.run('extra'),0)
            self.assertEqual(job.run('extra'),0)
        self.assertLessEqual(len(checked[0]),100)
        if sum(map(len,checked)) and job.load(job.DATA)['market']['verify']['total']>=200:
            self.assertFalse(checked[0]&checked[1])
        self.assertEqual(job.load(job.DATA)['items'],self.old['items'])
        before=job.DATA.read_bytes()
        self.assertEqual(job.run('main',timed_out=True),1)
        self.assertEqual(job.DATA.read_bytes(),before)


if __name__=='__main__':
    unittest.main()
