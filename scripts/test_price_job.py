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
